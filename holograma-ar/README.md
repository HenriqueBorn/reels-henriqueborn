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

---

# Mundo na mão

Globo 3D apoiado na palma, que voa quando você arremessa. A gravidade é real (9,81 m/s²) e a altura vem do tempo entre soltar e pegar.

```bash
./produzir_mundo.sh video.mov previa
./produzir_mundo.sh video.mov final saida/mundo.mp4
PULAR_RASTREIO=1 ./produzir_mundo.sh video.mov previa   # só mudou o config
```

Tudo em `config/mundo.json`:

- `arremessos`: lista de quadros `soltar` e `pegar`. Lista vazia = detecção automática pela velocidade da mão. Em gravação nova, comece com ela vazia: os valores atuais são do IMG_5153.
- `gravidade`: 9.81 é a Terra; 1.62 é a Lua (o globo sobe menos no mesmo tempo no ar, então aumente o intervalo).
- `mundo`: tamanho em metros, giro, nuvens e atmosfera. `luz`: direção e força da luz, sombra e contato.
- `camera.inclinacao_graus`: quanto a câmera olha para baixo. É estimado, não medido.

O globo fica sempre na frente da mão: dedos que passem por cima dele não são recortados.

Texturas da Terra: Solar System Scope (CC BY 4.0), via exemplos do three.js.

## Ciborgue advogado (IMG_4825)

```bash
./produzir_ciborgue.sh /caminho/IMG_4825.mov previa   # metade do tamanho
./produzir_ciborgue.sh /caminho/IMG_4825.mov final saida/IMG_4825_ciborgue.mp4
```

- `rastreamento/pessoa.py`: 478 pontos do rosto, 33 do corpo e recorte da pessoa (MediaPipe) → `public/pessoa.json`.
- `src/Ciborgue.tsx`: malha facial, olho biônico, circuitos no terno e cards dos pensamentos.
- `composicao/compor_ciborgue.py`: cards passam por trás da cabeça; celular e mão ficam na frente da malha do rosto.
- Textos, instantes, cores e posição dos cards: `config/ciborgue.json`. Os números dos cards são ilustrativos.
- Som: `python3 composicao/sonoplastia.py saida/IMG_4825_ciborgue.mp4 saida/IMG_4825_ciborgue_v2.mp4` troca o áudio por efeitos e trap original sintetizados no próprio código, nos instantes de `config/ciborgue.json`.
- Clima escuro: bloco `escuro` em `config/ciborgue.json` (exposição do fundo e da pessoa, contraste, saturação, vinheta e fitas de LED). Só a filmagem escurece; os hologramas não.

# Caneta: da Bic à Montblanc

`./produzir_caneta.sh` gera `saida/caneta_bic_montblanc.mp4`. Não precisa de gravação: tudo é modelado por código e iluminado no Blender (Cycles).

- `config/caneta.json`: todos os textos e os instantes de cada peça e etapa. Mudar só texto não exige renderizar de novo no Blender; mudar tempo exige apagar `public/caneta`.
- `src/canetas3d.tsx`: formas das duas canetas. `src/movimento-caneta.ts`: trajetória das peças e da câmera.
- `blender/caneta.py`: materiais, luz e câmera. `blender/texturas.py`: papel pautado e couro.
- `src/Caneta.tsx`: junta as imagens com as letras. `composicao/sonoplastia_caneta.py`: som sintetizado nos mesmos instantes.
