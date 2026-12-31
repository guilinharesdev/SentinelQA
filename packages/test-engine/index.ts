import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, errors, type Browser, type Page } from 'playwright';
import { fixtureOrigin, planSchema, type Step, type Target } from '../test-schema/index.js';

const viewport = { width: 1280, height: 800 };
const fixture = new URL('../../tests/fixtures/study.html', import.meta.url);

type Observation = string | number | boolean | null;
type RunStatus = 'passed' | 'failed' | 'timed-out' | 'infrastructure-error';
type StepResult = {
  position: number;
  step: Step;
  durationMs: number;
  status: RunStatus;
  expected?: Observation;
  actual?: Observation;
  error?: string;
  screenshot?: string;
  evidenceError?: string;
};

class AssertionMismatch extends Error {
  constructor(readonly expected: Observation, readonly actual: Observation) {
    super('Assertion did not match the observed value');
  }
}

function locate(page: Page, target: Target) {
  if ('role' in target) return page.getByRole(target.role, { name: target.name, exact: true });
  if ('label' in target) return page.getByLabel(target.label, { exact: true });
  if ('text' in target) return page.getByText(target.text, { exact: true });
  return page.getByTestId(target.testId);
}

async function assertEventually(
  expected: Observation,
  observe: () => Promise<Observation>,
  timeout: number,
) {
  const end = performance.now() + timeout;
  let actual: Observation;
  do {
    actual = await observe();
    if (actual === expected) return { expected, actual };
    await delay(Math.max(0, Math.min(40, end - performance.now())));
  } while (performance.now() < end);
  throw new AssertionMismatch(expected, actual);
}

async function executeStep(
  page: Page, step: Step, timeout: number, responses: Map<string, number>,
  screenshot: () => Promise<string>,
): Promise<Partial<StepResult>> {
  const target = 'target' in step ? locate(page, step.target) : null;
  const options = { timeout };
  const href = 'url' in step ? new URL(step.url, fixtureOrigin).href : '';
  // Strip fragments because HTTP responses are keyed by the transmitted URL.
  const responseUrl = href.split('#')[0];
  switch (step.action) {
    case 'navigate': {
      await page.goto(href, { ...options, waitUntil: 'domcontentloaded' });
      break;
    }
    case 'click': await target!.click(options); break;
    case 'fill': await target!.fill(step.value, options); break;
    case 'select': await target!.selectOption(step.value, options); break;
    case 'press': await target!.press(step.key, options); break;
    case 'check': await target!.check(options); break;
    case 'uncheck': await target!.uncheck(options); break;
    case 'hover': await target!.hover(options); break;
    case 'scroll': await target!.scrollIntoViewIfNeeded(options); break;
    case 'waitForElement': await target!.waitFor({ ...options, state: 'visible' }); break;
    case 'waitForNavigation': await page.waitForURL((url) => url.href === href, options); break;
    case 'screenshot': return { screenshot: await screenshot() };
    case 'assertVisible':
      return assertEventually(true, () => target!.isVisible(), timeout);
    case 'assertText':
      return assertEventually(step.expected, async () => {
        if (await target!.count() !== 1) return null;
        return (await target!.innerText(options)).trim();
      }, timeout);
    case 'assertUrl':
      return assertEventually(href, async () => page.url(), timeout);
    case 'assertCount':
      return assertEventually(step.expected, () => target!.count(), timeout);
    case 'assertEnabled':
      return assertEventually(step.expected, async () =>
        await target!.count() === 1 ? target!.isEnabled(options) : null, timeout);
    case 'assertResponseStatus':
      return assertEventually(step.expected, async () => responses.get(responseUrl) ?? null, timeout);
    case 'assertNumericValue':
      return assertEventually(step.expected, async () => {
        if (await target!.count() !== 1) return null;
        const value = await target!.evaluate((element) =>
          element instanceof HTMLInputElement || element instanceof HTMLOutputElement
            ? element.value
            : element.textContent, undefined, options);
        if (!value?.trim()) return null;
        const number = Number(value);
        return Number.isFinite(number) ? number : null;
      }, timeout);
  }
  return {};
}

export async function runFixture(input: unknown, outputDirectory: string) {
  const plan = planSchema.parse(input);
  const startedAt = new Date().toISOString();
  const started = performance.now();
  const deadline = started + plan.timeoutMs;
  const remaining = () => Math.max(1, Math.ceil(deadline - performance.now()));
  const steps: StepResult[] = [];
  const browserErrors: string[] = [];
  const failedRequests: { path: string; reason: string }[] = [];
  const responses = new Map<string, number>();
  let browser: Browser | undefined;
  let browserVersion: string | undefined;
  let error: string | undefined;
  let status: RunStatus = 'passed';

  try {
    const html = await readFile(fixture, 'utf8');
    browser = await chromium.launch({ timeout: remaining() });
    browserVersion = browser.version();
    const context = await browser.newContext({ viewport, serviceWorkers: 'block', acceptDownloads: false });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== fixtureOrigin || request.method() !== 'GET' || !request.isNavigationRequest()) {
        await route.abort('blockedbyclient');
        return;
      }
      const exists = ['/', '/defective'].includes(url.pathname);
      await route.fulfill({
        status: exists ? 200 : 404,
        contentType: 'text/html; charset=utf-8',
        headers: { 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'" },
        body: exists ? html : '<!doctype html><html lang="en"><title>Not found</title><h1>Not found</h1>',
      });
    });
    const page = await context.newPage();
    page.on('response', (response) => responses.set(response.url().split('#')[0], response.status()));
    page.on('requestfailed', (request) => {
      if (failedRequests.length < 50) failedRequests.push({
        path: new URL(request.url()).pathname,
        reason: request.failure()?.errorText ?? 'Unknown',
      });
    });
    const recordError = (message: string) => {
      if (browserErrors.length < 50) browserErrors.push(message.slice(0, 512));
    };
    page.on('pageerror', (exception) => recordError(exception.message));
    page.on('console', (message) => {
      if (message.type() === 'error') recordError(message.text());
    });

    for (const [index, step] of plan.steps.entries()) {
      if (performance.now() >= deadline) {
        status = 'timed-out';
        break;
      }
      const stepStart = performance.now();
      const position = index + 1;
      const timeout = Math.min(plan.stepTimeoutMs, remaining());
      const screenshot = async () => {
        const file = 'step-' + position + '.png';
        await page.screenshot({ path: join(outputDirectory, file), timeout: Math.min(1000, remaining()) });
        return file;
      };
      try {
        const evidence = await executeStep(page, step, timeout, responses, screenshot);
        steps.push({ position, step, status: 'passed', durationMs: performance.now() - stepStart, ...evidence });
      } catch (cause) {
        if (!browser.isConnected() || page.isClosed()) throw cause;
        const assertion = cause instanceof AssertionMismatch;
        status = performance.now() >= deadline || cause instanceof errors.TimeoutError
          ? 'timed-out'
          : assertion ? 'failed' : 'infrastructure-error';
        const result: StepResult = {
          position, step, status, durationMs: performance.now() - stepStart,
          error: cause instanceof Error ? cause.message.slice(0, 2000) : String(cause),
        };
        if (assertion) {
          result.expected = cause.expected;
          result.actual = cause.actual;
        }
        if (status !== 'infrastructure-error' && performance.now() < deadline) {
          try {
            result.screenshot = await screenshot();
          } catch {
            result.evidenceError = 'Screenshot capture did not complete';
          }
        }
        steps.push(result);
        break;
      }
    }
  } catch (cause) {
    status = 'infrastructure-error';
    error = cause instanceof Error ? cause.message.slice(0, 2000) : String(cause);
  } finally {
    try {
      await browser?.close();
    } catch {
      status = 'infrastructure-error';
      error = 'Browser shutdown failed';
    }
  }

  return {
    name: plan.name, schemaVersion: plan.schemaVersion, environment: plan.environment,
    status, startedAt, finishedAt: new Date().toISOString(),
    durationMs: performance.now() - started, browserVersion, viewport, steps,
    browserErrors, failedRequests, error,
  };
}
