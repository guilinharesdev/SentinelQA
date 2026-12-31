export const commercialPlans = [
  {
    slug: 'free', name: 'Free', monthlyPriceUsd: 0, projectLimit: 1, monthlyCredits: 20,
    benefits: ['Criador básico de testes', 'Retenção limitada de evidências'],
  },
  {
    slug: 'indie', name: 'Indie', monthlyPriceUsd: 19, projectLimit: 3, monthlyCredits: 200,
    benefits: ['Geração de testes assistida por IA', 'Testes agendados', 'Relatórios padrão'],
  },
  {
    slug: 'startup', name: 'Startup', monthlyPriceUsd: 49, projectLimit: 10, monthlyCredits: 750,
    benefits: ['Integração com GitHub', 'Regressão visual', 'Colaboração em equipe'],
  },
  {
    slug: 'team', name: 'Team', monthlyPriceUsd: 149, projectLimit: 30, monthlyCredits: 2500,
    benefits: ['Análises avançadas', 'Maior concorrência', 'Retenção estendida de evidências'],
  },
  {
    slug: 'enterprise', name: 'Enterprise', monthlyPriceUsd: null, projectLimit: null, monthlyCredits: null,
    benefits: ['Controles avançados da organização', 'Suporte e implantação negociados'],
  },
] as const;
