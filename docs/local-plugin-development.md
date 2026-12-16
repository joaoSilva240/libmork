# Desenvolvimento local de plugins

Configure `LIBMORK_LOCAL_PLUGINS_DIR` no servidor para um diretório com um subdiretório por plugin (`<root>/<plugin-id>/`). Cada build precisa incluir `manifest.json` e os assets indicados em `manifest.entries`. O comando `libmork-plugin dev` pode sincronizar os arquivos para essa estrutura.

Na página **Mestre → Sistemas → Manual & Dev Local**, carregue um build para registrá-lo no `PluginRegistry` deste navegador. A página verifica o diretório a cada dois segundos enquanto a aba de desenvolvimento local estiver aberta. Quando qualquer arquivo do build muda, um fingerprint do conteúdo gera uma URL de assets nova; o `PluginLoader` descarrega e importa de novo o módulo ESM sem recompilar o host. O plugin permanece registrado neste navegador após sair da página Sistemas; recarregar a página limpa esse estado em memória.

As APIs de listagem e assets locais exigem sessão autenticada com papel de Mestre. Os assets são servidos somente da raiz configurada, com allowlist de extensões, validação de segmentos e checagem de symlinks. Builds locais não alteram instalações persistidas e não são carregados automaticamente para outros usuários ou navegadores.
