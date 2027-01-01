export type Article = { title: string; intro: string; sections: { title: string; body: string }[] };

export const articles: Record<string, Article> = {
  '/recursos': {
    title: 'Recursos',
    intro: 'Do plano de teste à evidência, acompanhe o que o navegador realmente encontrou.',
    sections: [
      { title: 'Planos revisáveis', body: 'Defina etapas e resultados esperados em JSON. Revise o plano antes de iniciar uma execução.' },
      { title: 'Execução em Chromium', body: 'O navegador percorre o roteiro, mede a duração de cada etapa e verifica as condições previstas.' },
      { title: 'Relatórios com evidências', body: 'Veja a diferença entre o valor esperado e o observado. Nas etapas com captura, confira a imagem do navegador.' },
      { title: 'Histórico por organização', body: 'Consulte execuções anteriores e compartilhe o contexto com pessoas que têm acesso à organização.' },
    ],
  },
  '/como-funciona': {
    title: 'Como funciona',
    intro: 'Escolha o que verificar e acompanhe cada etapa do teste.',
    sections: [
      { title: 'Crie um projeto', body: 'Entre na sua organização e cadastre um projeto no painel.' },
      { title: 'Salve um roteiro', body: 'Use o plano inicial da aplicação de demonstração como ponto de partida e ajuste o resultado esperado.' },
      { title: 'Execute e revise', body: 'Inicie o teste, aguarde o navegador e abra o relatório para ver o que aconteceu.' },
    ],
  },
  '/documentacao': {
    title: 'Documentação',
    intro: 'Execute seu primeiro teste no Study Lab e aprenda a interpretar o relatório.',
    sections: [
      { title: '1. Crie uma organização e um projeto', body: 'Entre no painel e crie uma organização. Na Visão geral, escolha Começar com um projeto, dê um nome e salve. Se já existe um projeto ativo, use Abrir projeto para testar.' },
      { title: '2. Revise e salve o roteiro', body: 'Abra Novo teste. O editor já traz um roteiro para o Study Lab, o ambiente controlado desta versão. Revise o JSON e clique em Salvar teste. Se a IA estiver configurada, você também pode descrever o cenário com dados fictícios, gerar um rascunho e revisá-lo antes de salvar.' },
      { title: '3. Execute e acompanhe', body: 'Clique em Executar teste. O pedido entra na fila e o painel abre o relatório. Se fechar o relatório, você pode reabri-lo em Execuções.' },
      { title: '4. Confira a evidência', body: 'Veja os passos executados, as verificações e a captura quando disponível. Em uma falha de verificação, compare o valor esperado com o observado. Se aparecer um erro de infraestrutura, confira a fila antes de tentar novamente.' },
      { title: 'Experimente uma falha conhecida', body: 'Crie outro teste e troque a rota inicial do roteiro para /defective. Execute e compare o relatório com o do primeiro teste. A execução desta versão está limitada ao Study Lab.' },
    ],
  },
  '/novidades': {
    title: 'Novidades',
    intro: 'O que já está disponível no SentinelQA.',
    sections: [
      { title: 'Painel e histórico', body: 'Cadastro, projetos, edição de planos JSON e consulta aos resultados das execuções.' },
      { title: 'Execução em segundo plano', body: 'Os pedidos entram na fila, e o worker executa o roteiro no Chromium e salva o relatório.' },
    ],
  },
  '/sobre': {
    title: 'Sobre o SentinelQA',
    intro: 'Uma ferramenta de QA para empreendedores e desenvolvedores que querem testar seus projetos com evidências.',
    sections: [{ title: 'O que orienta o produto', body: 'Cada resultado precisa vir de uma condição verificável e de uma observação do navegador.' }],
  },
  '/contato': {
    title: 'Contato',
    intro: 'Fale com a equipe sobre o SentinelQA.',
    sections: [{ title: 'WhatsApp', body: '[A PREENCHER]' }, { title: 'E-mail', body: '[A PREENCHER]' }],
  },
  '/privacidade': {
    title: 'Política de privacidade',
    intro: '[A PREENCHER]',
    sections: [],
  },
  '/termos': {
    title: 'Termos de serviço',
    intro: '[A PREENCHER]',
    sections: [],
  },
  '/seguranca': {
    title: 'Segurança',
    intro: 'Como o produto restringe o acesso aos testes e às evidências.',
    sections: [
      { title: 'Acesso por organização', body: 'A API verifica a participação na organização para disponibilizar projetos, relatórios e capturas.' },
      { title: 'Ambiente controlado', body: 'A versão atual executa testes apenas na aplicação de demonstração incluída no projeto.' },
      { title: 'Canal para relatar um problema', body: '[A PREENCHER]' },
    ],
  },
};

export const faq = [
  ['O que o SentinelQA testa hoje?', 'A versão atual executa roteiros em Chromium na aplicação de demonstração controlada.'],
  ['Como posso reproduzir uma falha?', 'A demonstração inclui uma rota com defeito conhecido. O relatório mostra o que era esperado e o que apareceu na tela.'],
  ['Como vou assinar?', 'A assinatura e o pagamento serão feitos pela aba Planos do próprio site. A aba já apresenta preços provisórios. Os meios de pagamento estão [A PREENCHER].'],
];
