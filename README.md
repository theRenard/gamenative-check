# Game Check

Estensione per Raycast su macOS per verificare il possesso di giochi su Steam e GOG e consultare i report di compatibilità e prestazioni di GameNative.

## Installazione e utilizzo

Il comando **Check Current Page** legge il contenuto della scheda attiva tramite [Raycast Companion](https://manual.raycast.com/browser-extension) per Safari, Firefox e browser Chromium. Assegnagli una scorciatoia nelle impostazioni di Raycast per lanciarlo direttamente dalla pagina del gioco. Il rilevamento usa intestazioni e metadati e può chiederti di scegliere o correggere il titolo. Senza Companion puoi selezionare il titolo nella pagina o usare **Search Games**.

Dalla cartella del repository, con Node.js 22.22.2 o successivo:

```sh
cd raycast
npm ci
npm run dev
```

Per una prima prova, apri [For The King su Fanatical](https://www.fanatical.com/en/game/for-the-king) e lancia **Check Current Page**. Scegli **Device SoC** in **Open Game Check Settings** e riapri il comando per applicare la modifica. Game Check ricorda il titolo scelto per la pagina e conserva il risultato per dieci minuti. **Refresh GameNative** ripete la richiesta.

Apri **Open Game Check Settings** per salvare SteamID64 e chiave Web API e, per GOG, scegliere un file di testo UTF-8 con un titolo per riga. Raycast salva la chiave come preferenza di tipo password. La chiave viene inviata solo a Steam quando scegli **Sync Steam Library** in **Manage Libraries**. I controlli successivi usano la libreria Steam importata localmente. Game Check rilegge il file GOG all’apertura del comando, quindi puoi aggiornarne il contenuto senza riselezionarlo. Puoi anche incollare i titoli manualmente in **Manage Libraries**.

### Sincronizzare il profilo pubblico GOG

In **Open Game Check Settings → GOG Public Profile**, inserisci il nome utente o il link alla scheda Games. Apri **Manage Libraries → Manage GOG → Sync GOG Public Profile**. Game Check scarica tutte le pagine e salva la libreria solo dopo aver verificato il totale. Ripeti la sincronizzazione quando cambia la libreria. La copia del profilo ha precedenza sul file GOG, se configurato; rimuovi il profilo dalle preferenze per tornare agli altri metodi.

## GameNative

Game Check consulta l’API pubblica usata dalla [pagina di compatibilità](https://gamenative.app/compatibility/). La stima usa i report con FPS positivi e sceglie la fascia di 10 FPS che contiene più misurazioni. Mostra la media della fascia e quanti report la compongono sul totale delle misurazioni ricevute (fino a 200 report per richiesta). A parità sceglie la fascia più bassa. Con valori sparsi mostra la media complessiva e segnala che manca una fascia ricorrente. Un singolo report viene indicato come tale.

## Sviluppo

Dalla cartella `raycast`:

```sh
npm ci
npm test
npm run typecheck
npm run build
```

## Privacy e licenza

Le librerie importate restano nella memoria locale di Raycast. Il contenuto della pagina viene analizzato in locale. GameNative riceve il titolo del gioco e i parametri della ricerca dei report. Steam riceve SteamID e chiave soltanto durante la sincronizzazione; GOG riceve il nome del profilo pubblico.

Il codice e le icone di Game Check sono distribuiti con licenza [MIT](LICENSE). I servizi e i marchi citati mantengono le proprie condizioni.
