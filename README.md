# Maker

Editor per colorare modelli 3D da stampare con più filamenti. Funziona nel browser, senza installare niente.

## Come si apre

Scarica il file `maker.html` e fai doppio clic: si apre nel browser (Chrome, Edge, Firefox o Safari recenti).
Al primo avvio c'è già un pulcino di prova. Per usare un tuo modello: **File → Apri modello…**, oppure trascinalo nella finestra.

I modelli restano sul tuo computer. Solo le funzioni di IA inviano qualcosa: foto del modello, descrizione e colori, a Claude.

## Le quattro aree

| Area | A cosa serve |
|---|---|
| **Colora** | Pennello, sfera, triangolo, riempi, altezza, forme, linee di confine, gomma, selezioni, simmetria, livelli |
| **Anteprima** | Mostra gli strati come usciranno dall'ugello, trova i colori troppo piccoli e li corregge |
| **Celle** | Divide il modello in parti da colorare con un clic |
| **IA** | Metti qualche punto di colore, descrivi il risultato e ottieni una bozza |

`Ctrl+K` (o `⌘K`) cerca qualsiasi comando. `Tab` passa da un'area all'altra. L'elenco dei tasti è nel menu **Aiuto**.

## File

- Apre: STL, OBJ, GLB, 3MF e i progetti salvati da Maker.
- Salva: 3MF per vari slicer, OBJ e progetto Maker.

## Limiti da conoscere

- I 3MF sono stati riaperti e confrontati con Maker, ma **non ancora provati dentro uno slicer vero**. Prima di stampare controlla l'anteprima dello slicer.
- L'IA funziona solo dalla versione pubblicata su claude.ai. Dal file scaricato c'è la «Bozza dai punti», che non usa IA.
- La libreria contiene filamenti Bambu, con colori indicativi; puoi aggiungere i tuoi.
- L'Anteprima mostra solo i colori delle pareti: tempi, supporti e spurghi li calcola lo slicer.
- I progetti `.meshdab` non si possono aprire.

## Per chi programma

`npm install`, poi `npm run build` (crea `maker.html`), `npm run check` e `npm test`. Il codice è in `src/`.
