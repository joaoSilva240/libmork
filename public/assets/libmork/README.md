# Libmork — Monochrome Grimdark

- `icons/`: 21 símbolos, PNG transparente 128×128 em branco, preto e pergaminho; SVG vetorizado com currentColor.
- `brand/`: recortes da prancha original, variações e favicon; emblem.svg vetorizado.
- `banner/`: JPEG original recortado (1536×270).
- `design/`: prancha SVG editável, tokens JSON e CSS independente de framework.

Copie as pastas para public/assets/libmork e importe theme.css no ponto de entrada da aplicação. Exemplo: `<img src="/assets/libmork/icons/dice-white.png" width="24" height="24" alt="Dados">`. Use classes lm-button, lm-surface, lm-input e lm-tab conforme necessário. Fontes não incluídas; instale Cinzel e Source Serif 4 separadamente ou utilize os fallbacks.

Os ícones e marcas foram extraídos de uma imagem conceitual raster; ampliações não acrescentam detalhes e os SVGs de símbolos são aproximações por contorno. A prancha de componentes foi reconstruída como vetores nativos. Não é uma implementação oficial de Material Design 3 nem foi testada no código do Libmork.
