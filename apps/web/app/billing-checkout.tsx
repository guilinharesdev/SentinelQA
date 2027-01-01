'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from './api';

type EmbeddedCheckout = { mount(target: HTMLElement): void; destroy(): void };
type StripeFactory = (key: string) => {
  initEmbeddedCheckout(options: { clientSecret: string }): Promise<EmbeddedCheckout>;
};
type StripeWindow = Window & { Stripe?: StripeFactory };

let stripeScript: Promise<StripeFactory> | undefined;

function loadStripe() {
  stripeScript ??= new Promise<StripeFactory>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://js.stripe.com/v3/';
    script.onload = () => {
      const stripe = (window as StripeWindow).Stripe;
      if (stripe) resolve(stripe);
      else reject(new Error());
    };
    script.onerror = () => {
      script.remove();
      stripeScript = undefined;
      reject(new Error());
    };
    document.head.append(script);
  });
  return stripeScript;
}

export function BillingCheckout({ path, publishableKey }: { path: string; publishableKey: string }) {
  const target = useRef<HTMLDivElement>(null);
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!clientSecret) return;
    let disposed = false;
    let checkout: EmbeddedCheckout | undefined;
    void loadStripe().then(async (stripe) => {
      if (disposed) return;
      checkout = await stripe(publishableKey).initEmbeddedCheckout({ clientSecret });
      if (disposed || !target.current) checkout.destroy();
      else checkout.mount(target.current);
    }).catch(() => {
      if (!disposed) {
        setClientSecret('');
        setError('Não foi possível abrir o checkout Stripe.');
      }
    });
    return () => {
      disposed = true;
      checkout?.destroy();
    };
  }, [clientSecret, publishableKey]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const plan = new FormData(event.currentTarget).get('plan');
      const result = await api<{ clientSecret: string }>(path + '/billing/checkout', {
        method: 'POST', body: { plan },
      });
      setClientSecret(result.clientSecret);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar o checkout.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel" aria-label="Cobrança em sandbox">
    <div className="panel-heading"><h2>Assinatura de teste</h2></div>
    <div className="panel-footer">
      {!clientSecret && <form onSubmit={start}>
        <label>Plano <select name="plan">
          <option value="indie">Indie</option>
          <option value="startup">Startup</option>
          <option value="team">Team</option>
        </select></label>
        <button className="primary" disabled={busy}>Abrir checkout de teste</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      {clientSecret && <button type="button" onClick={() => setClientSecret('')}>Fechar checkout</button>}
      <div ref={target} />
    </div>
  </section>;
}
