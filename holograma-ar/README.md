# Holograma AR

Interface holográfica em pós-produção: sai da lateral da mão (ou de um objeto plano), acompanha o movimento, passa por trás dos dedos e reflete na mesa.

## Usar

```bash
npm ci && pip install -r requirements.txt     # precisa também de ffmpeg
./produzir.sh video.mov previa                # 540x960, valida o rastreamento
./produzir.sh video.mov final saida/reel.mp4  # 1080x1920, 4 subquadros de motion blur
PULAR_RASTREIO=1 ./produzir.sh video.mov previa   # só mudou texto, cor ou tempo
```

Diagnóstico com a âncora desenhada, depois de uma prévia:
`python3 composicao/compor.py video.mov trabalho/diagnostico.mp4 --escala 0.5 --diagnostico`

## O que editar

| Arquivo | Conteúdo |
|---|---|
| `config/holograma.json` | textos, números, gráficos, cores, tempos, tamanho do painel, intensidade das luzes |
| `config/cena.json` | dados da gravação: linha da mesa, quadros sem mão, modo de rastreamento |
| `config/correcoes.json` | correções manuais por quadro |
| `public/movimento.json` | gerado: posição, escala, rotação, inclinação, cantos, confiança e toques por quadro |

**Números.** `{"de": 0, "ate": 87, "sufixo": "%"}` conta até um valor fixo. `{"dado": "toques"}` mostra o dado medido no vídeo.

**Gráficos.** `linha`, `barras3d`, `trajetoria3d` e `medidor`. Com `"valores": [12, 30, 45]`, `linha`, `barras3d` e `medidor` usam os seus números.

**Teclado e texto.** `digitacao.texto` é escrito uma letra por toque detectado (até 16 neste vídeo; uma palavra por linha). `"ativo": false` volta a mostrar o número de cada tela. `teclado` define posição, tamanho e quantidade de teclas.

**Correção manual.** O campo `resumo.revisar` do `movimento.json` lista os quadros de baixa confiança. Exemplo:

```json
{ "correcoes": [ { "quadro": 151, "x": 610, "y": 985, "rotacao": -3, "raio": 6 } ] }
```

Depois rode `python3 rastreamento/rastrear.py trabalho/quadros --reusar-mascara` e a prévia com `PULAR_RASTREIO=1`.

## Gravação nova

- **Câmera fixa** (tripé) e pelo menos meio segundo **sem a mão no quadro**: é dali que sai o fundo limpo usado na oclusão. Informe esses quadros em `quadros_sem_mao`.
- Ajuste `linha_mesa_y`, a borda da mesa em pixels.
- **Objeto plano na mão** (celular, cartão, livro): use `"modo": "plano"`, com os 4 cantos em `quad_referencia` no quadro `quadro_referencia`. Objeto com textura rastreia melhor. O modo foi validado com movimento sintético em `testes/teste_plano.py`, ainda não com uma gravação real.

## Como funciona

1. `rastreamento/rastrear.py`: máscara por diferença contra o fundo limpo; fluxo óptico Lucas-Kanade com verificação ida e volta e RANSAC; a silhueta corrige a deriva; Savitzky-Golay suaviza.
2. `src/`: cena Three.js em Remotion, com a mesma distância focal do rastreamento. Peças reutilizáveis em `componentes.tsx` e `graficos.tsx`.
3. `composicao/compor.py`: soma em luz linear, oclusão, luz indireta, reflexo com a refletância do tampo medida na filmagem e motion blur por subquadros. Quadros sem holograma passam intactos para a codificação e o áudio é copiado sem recodificar.
