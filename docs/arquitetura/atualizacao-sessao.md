# Atualização da sessão em segundo plano

Ao retornar à aba, o aplicativo revalida o perfil no Supabase. Eventos de autenticação da mesma identidade mantêm a tela atual durante a consulta. Uma falha temporária preserva o perfil já validado enquanto a autorização local de oito horas continuar válida.

O primeiro acesso e a troca de identidade continuam aguardando a validação. Uma resposta que indique falta de acesso encerra a autorização correspondente. O logout remove a autorização local.

O teste `frontend/tests/auth-background.browser.js` usa a instância local de homologação com as contas de `scripts/simular-pdv-local.mjs`. Ele simula o evento de sessão, atrasa a consulta do perfil e verifica a preservação do carrinho. Também simula uma resposta 503.
