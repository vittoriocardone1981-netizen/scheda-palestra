# App scheda palestra

Web app installabile (PWA) per la scheda di palestra: segna kg e ripetizioni di ogni serie, timer di recupero, storico, esportazione. Tutti i dati restano sul telefono (memoria locale del browser), nessun server e nessun account.

## Cosa fa
- Mostra la seduta del giorno (lunedì, mercoledì, venerdì), divisa per sala e zona.
- Per ogni serie: kg, ripetizioni e tasto di completamento. I valori della volta precedente sono già inseriti.
- Timer di recupero automatico a ogni serie, con vibrazione e suono. Pulsanti -15 s, +15 s e Salta. Mostra il prossimo esercizio (le superserie si alternano da sole).
- Cronometro della seduta: giallo a 60 minuti, rosso oltre i 70.
- Progressione: se nell'ultima seduta hai fatto il massimo delle ripetizioni su tutte le serie, propone +2,5 kg.
- Settimana di scarico (impostazioni): una serie in meno e carichi -10%.
- Storico, esportazione (JSON di backup e CSV) e importazione del backup.
- Tiene lo schermo acceso durante l'allenamento (dove il telefono lo permette).

## File
- `scheda.json`: gli esercizi, le serie, le ripetizioni e i recuperi (secondi). Per cambiare la scheda si modifica questo file; la versione leggibile è `allenamento/palestra/scheda_v1.md`.
- `index.html`, `style.css`, `app.js`: l'app.
- `manifest.webmanifest`, `sw.js`, `icons/`: installazione e uso senza rete.

## Come metterla sul telefono
L'app deve stare su un indirizzo `https` per installarsi e funzionare senza rete. Opzioni gratuite:
1. **Netlify Drop** o **Cloudflare Pages**: trascini la cartella `app_palestra` e ottieni un indirizzo.
2. **GitHub Pages** da un repository separato e pubblico che contiene solo questa cartella (nessun dato personale).

Poi su Android: apri l'indirizzo in Chrome, menu ⋮, «Installa app» (o «Aggiungi a schermata Home»). Al primo avvio carica la scheda; dopo funziona anche senza rete.

## Limiti
- Il timer è affidabile con lo schermo acceso. Se il telefono si blocca, la sveglia può arrivare in ritardo: riaprendo l'app il tempo è comunque corretto.
- Se cancelli i dati del browser perdi lo storico: esporta il backup ogni tanto (Impostazioni).
- Provata solo in un browser da computer con vista mobile, non su un telefono Android vero.
