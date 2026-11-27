# Noughts and Crosses (tic tac toe), but in 3D

This unremarkable game was a short experiment in vibe coding entirely using local models in 32GB RAM.

## Setup

- Laptop with 32GB RAM and integrated Intel Arc graphics (Core Ultra Series 2 CPU)
- 24GB shared GPU memory (increased from the default 18GB via Intel Graphics Software app)
- Inkling 2 Mini [4-bit quant from unsloth](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF) - UD-IQ4_XS plus the DSpark Q8_0 draft model for speculative decoding
- [Unsloth's llama.cpp b12649 build](https://github.com/unslothai/llama.cpp/releases/tag/b12649-mix-c7059d6)
- [OhMyGame](https://www.ohmygame.ai/) open source AI app builder

OhMyGame configured with custom local endpoint http://127.0.0.1:1337/v1 configured as the language model, with 100k context and 20k max output tokens.

llama.cpp run command:

```cmd
llama-server.exe --model model.gguf --mmproj mmproj.gguf --model-draft dspark-Inkling-2-Mini-Q8_0.gguf --spec-type draft-dspark --spec-draft-n-max 2 --n-gpu-layers-draft 99 --temp 1.0 --top-p 1.0 --top-k 0 --min-p 0.0 --jinja -ngl 99 -c 100000 -ub 64 -ctk q8_0 -ctv q8_0 --host 127.0.0.1 --port 1337
```

### Notes

When [Jan.ai](https://www.jan.ai/) comes bundled with llama.cpp b12600+ to support Inkling 2, I recommend using that for more easily downloading and hosting the Inkling model.

Speculative decoding support from Unsloth's build didn't give any noticeable speed increase over mainline llama.cpp.

## Build

### Prompts

These are the prompts I used:

> tic tac toe but with  a 3d view of the board

> 1: make the centre cell off limits - it's not possible for a human player to select that cell with the current controls otherwise, plus i think this will add more depth to the game 2: highlight the cube being selected (maybe change to yellow outline?) so it is more obvious which cell is about to be placed.

## Stats

- 6.5hrs agent time
- 5.5M input tokens (91% from cache)
- 55K output tokens
- 3-30 tokens per second
