# Mappe RethinkMOB

Strumento web per generare mappe di percorso brandizzate, da usare nei deck, nelle locandine, sui social e nei documenti per il Comune.

Gira interamente nel browser. Nessun server, nessun login, nessuna installazione: si apre un indirizzo e si lavora.

**Dati:** OpenStreetMap via Overpass, © OpenStreetMap contributors, licenza ODbL. L'attribuzione è già stampata nel piè di ogni mappa esportata. Non rimuoverla: è la condizione d'uso della licenza.

---

## Pubblicare online in cinque minuti

1. Su GitHub crea un repository nuovo, per esempio `mappe-rethinkmob`. Può essere pubblico o privato: con GitHub Pages su repo privato serve un piano a pagamento, quindi per il team la strada semplice è pubblico.
2. Carica tutti i file di questa cartella mantenendo la struttura, con **Add file → Upload files**. Trascina anche la cartella `data`.
3. Vai in **Settings → Pages**.
4. Alla voce *Source* scegli **Deploy from a branch**, poi ramo `main` e cartella `/ (root)`. Salva.
5. Dopo un paio di minuti l'indirizzo compare in cima alla stessa pagina, nella forma `https://<tuo-utente>.github.io/mappe-rethinkmob/`. Quello è il link da dare al team.

Il file `.nojekyll` serve a impedire a GitHub di processare il sito come un blog Jekyll. Lascialo dov'è.

Per aggiornare qualcosa basta modificare il file su GitHub e salvare: il sito si ricostruisce da solo.

---

## Come si usa

**Scegli partenza e arrivo.** Due modi: dal menu *Punti noti*, che contiene i luoghi ricorrenti già georeferenziati, oppure premendo *Partenza* o *Arrivo* e cliccando sulla mappa. Il punto cliccato viene agganciato al nodo stradale più vicino, quindi il percorso parte sempre da una strada vera.

**Vincola il percorso a una strada.** Nel campo *Vincola alla strada* scrivi il nome, per esempio `Viale Guglielmo Marconi`, e premi Invio. Il calcolo preferirà quella strada e ci resterà finché è possibile. Puoi aggiungerne più di una quando il percorso ne attraversa diverse. I nomi disponibili si autocompletano mentre scrivi.

**Scegli la rete.** *Strade veicolari* per gli assi da chiudere al traffico. *Ciclopedonale e strade minori* per corse, pedalate e percorsi su ciclabile: è la modalità giusta per «La strada è di tutti».

**Aggiungi i punti di attivazione.** Premi *Aggiungi cliccando sulla mappa* e clicca dove serve. Ogni punto prende un numero progressivo e un'etichetta modificabile. Sono le postazioni da assegnare agli sponsor.

**Regola l'inquadratura** con il cursore: più basso è il valore, più il percorso riempie la mappa.

**Esporta.** *SVG* per i deck, la stampa e qualsiasi ritocco successivo in Figma o Illustrator, perché resta vettoriale e modificabile. *PNG* a 3200×1800 per social e anteprime rapide.

Nota sui font: l'SVG richiama Inter e JetBrains Mono. Se apri il file in Illustrator o Figma su una macchina dove non sono installati, i testi ripiegano su un font di sistema. Sono entrambi gratuiti su Google Fonts.

---

## Cambiare zona o aggiornare i dati

Il file `data/pescara.json` contiene la base cartografica compressa: 3.431 archi stradali, 3.313 edifici, verde e acqua, in 330 KB.

Per rigenerarlo, o per coprire un'altra città:

1. Vai su [overpass-turbo.eu](https://overpass-turbo.eu) e lancia questa query, sostituendo il riquadro di coordinate `(sud,ovest,nord,est)`:

```
[out:json][timeout:120];
(
  way["building"](42.4480,14.1990,42.4800,14.2320);
  way["highway"](42.4480,14.1990,42.4800,14.2320);
  way["natural"="water"](42.4480,14.1990,42.4800,14.2320);
  way["waterway"](42.4480,14.1990,42.4800,14.2320);
  relation["natural"="water"](42.4480,14.1990,42.4800,14.2320);
  way["leisure"~"park|garden|pitch"](42.4480,14.1990,42.4800,14.2320);
  way["landuse"~"grass|forest|recreation_ground"](42.4480,14.1990,42.4800,14.2320);
);
out geom;
```

2. Esporta in GeoJSON e salvalo come `export.geojson`.
3. Lancia `python3 tools/prep_data.py`, che scrive il nuovo `data/pescara.json`.
4. In `tools/prep_data.py` aggiorna `BBOX`, il dizionario `anchors` con i luoghi ricorrenti della nuova zona, e l'insieme `SHORE` con i nomi delle strade lungomare, che servono a ricavare il profilo del mare.

Se la città non è sul mare, svuota `SHORE`: il livello del mare semplicemente non verrà disegnato.

---

## Limiti da conoscere

Il tracciato è calcolato sulla rete stradale reale, ma **non è una validazione viabilistica**. Ogni mappa lo dichiara nel piè di pagina. Prima di presentare un percorso come praticabile va confrontato con gli uffici comunali.

Il profilo del mare è ricavato dalle strade lungomare mappate, con uno scostamento verso il largo. Per un profilo esatto aggiungi `way["natural"="coastline"]` alla query Overpass.

Non ci sono i landmark illustrati. Quelli restano lavoro di illustrazione.

---

## Struttura dei file

```
index.html            interfaccia
app.css               stile, allineato al design system RethinkMOB
app.js                decodifica dati, routing, rendering SVG, export
data/pescara.json     base cartografica compressa
tools/prep_data.py    rigenera la base a partire da un export Overpass
.nojekyll             disattiva Jekyll su GitHub Pages
```
