# Vina Chess (Cờ Nhân Đức)

A browser version of Vina Chess: a 9×9 board, 27 pieces per side and 12 piece types, each representing a virtue. Two players on one computer; capture the enemy King to win.

## Run

```
npm install
npm run dev     # then open the printed URL (usually http://localhost:5173)
npm test        # movement rule tests
npm run build   # production build into dist/
```

## Custom artwork

Pieces are drawn as placeholder tokens. Drop PNGs named `{color}-{type}.png` (for example `red-spy.png`, `blue-king.png`) into `public/pieces/` and they replace the matching tokens.

Types: pikeman, elephant, musketeer, bowman, healer, spy, knight, cannon, swordman, general, queen, king.

## Not implemented yet

War Elephant front/side immunity, Healer revive, the Spy shared move, the Musketeer double capture, and a computer opponent.
