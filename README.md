# Mapas curriculares SENAI × Cisco

Aplicação pública para consulta de mapas curriculares e área administrativa para criação e edição. A persistência usa TiDB Cloud e o projeto está preparado para publicação na Vercel.

## Recursos

- vários cursos, módulos, unidades curriculares e cursos Cisco;
- links públicos somente para leitura em `/mapa/:id`;
- login administrativo com cookie `HttpOnly` assinado;
- criação, edição e exclusão protegidas também no backend;
- PPC em PDF armazenado como `LONGBLOB` no TiDB, com limite de 3 MB;
- conexão TiDB com TLS;
- interface responsiva e navegação pelo mapa.

## Configuração

Copie `.env.example` para `.env` e preencha todas as variáveis. Não versione esse arquivo.

No PowerShell:

```powershell
Copy-Item .env.example .env
```

Variáveis obrigatórias:

- `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE`;
- `TIDB_ENABLE_SSL=true`;
- `ADMIN_USER` e `ADMIN_PASSWORD`;
- `SESSION_SECRET`, com pelo menos 32 caracteres aleatórios.

No painel da Vercel, cadastre as mesmas variáveis em **Project Settings → Environment Variables**. A função está configurada para a região de São Paulo (`gru1`), próxima ao banco.

## Desenvolvimento e validação

```sh
npm install
npm run check
npm run dev
```

Na primeira execução da API, a tabela `mind_maps` é criada automaticamente. Para importar uma única vez o mapa legado de Assistente de Análise de Dados:

```sh
npm run db:seed
```

O script não duplica um mapa com o mesmo nome.

## Publicação

Após configurar as variáveis na Vercel, conecte o repositório GitHub ao projeto ou execute `vercel`. Antes de qualquer `git commit` ou `git push`, obtenha confirmação expressa do proprietário do projeto.

## Segurança

Credenciais nunca devem aparecer no frontend nem em arquivos versionados. Como uma senha de banco foi compartilhada em texto durante a configuração inicial, ela deve ser rotacionada antes da publicação.
