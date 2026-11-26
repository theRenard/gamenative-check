# Game Check

Estensione per Safari su macOS, Chrome e Firefox. Sulle pagine di gioco riconosciute, Game Check inserisce in cima un riquadro richiudibile con lo stato delle librerie, una sintesi delle prestazioni. Il riquadro appare sui domini autorizzati in Safari. La verifica automatica invia a GameNative il titolo rilevato. Le liste complete dei giochi restano locali.

Apri Game Check dalla barra di Safari sulla pagina di un gioco. Il popup rileva il titolo e mostra la collezione importata e i report GameNative per la GPU selezionata. Puoi cambiare il titolo e ripetere la verifica. Il rilevamento usa intestazioni e metadati della pagina, quindi su una recensione, una pagina con più giochi o una localizzazione diversa può servire una correzione.

L’interfaccia segue la lingua del browser. È disponibile in italiano e inglese, con l’inglese come predefinito per le altre lingue. Le note dei report restano nella lingua originale.

## Prova in Safari

1. In Safari → Impostazioni → Avanzate, attiva **Mostra funzionalità per sviluppatori web**.
2. In Safari → Impostazioni → Sviluppatore, scegli **Add Temporary Extension…** e seleziona la cartella `extension`, quella che contiene `manifest.json`. Puoi anche selezionare lo ZIP direttamente. Safari può chiederti di autenticarti per caricare l’estensione temporanea.
3. Apri [For The King su Fanatical](https://www.fanatical.com/en/game/for-the-king) e ricarica la pagina dopo aver concesso a Game Check l’accesso a Fanatical. Il riquadro appare in cima. Il pulsante **Game Check** apre il popup. Se il popup segnala un errore di rete per GameNative, controlla il permesso per `api.gamenative.app` nelle impostazioni dell’estensione.
4. Per configurare le librerie, espandi **Configura librerie**. La ricerca di compatibilità funziona anche senza importarle.

Safari può rimuovere l’estensione temporanea dopo 24 ore o alla chiusura dell’app. [Documentazione Apple](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

## Prova in Chrome o Firefox

- **Chrome 148 o successivo**. Estrai `Game-Check-Chrome.zip`. In `chrome://extensions` attiva **Modalità sviluppatore**, seleziona **Carica estensione non pacchettizzata** e scegli la cartella che contiene `manifest.json`.
- **Firefox 140 o successivo**. In `about:debugging#/runtime/this-firefox` seleziona **Carica componente aggiuntivo temporaneo** e scegli `Game-Check-Firefox.zip`. Firefox rimuove l’estensione temporanea al riavvio.

Apri o ricarica una pagina di gioco autorizzata per vedere il riquadro. Ogni browser ha le proprie librerie importate. Questi ZIP sono pacchetti di sviluppo.

## Librerie

- **Steam**. Inserisci SteamID64 e una [chiave Web API](https://steamcommunity.com/dev/apikey). I dettagli giochi del profilo devono essere visibili all’API. Se preferisci mantenere il profilo privato o non hai una chiave, incolla la lista dei titoli. La chiave viene inviata solo alla Web API Steam per l’importazione e non viene salvata.
- **GOG**. Accedi al tuo account GOG in Safari. Sulla [pagina account](https://www.gog.com/account) apri il popup e scegli **Importa da GOG**. La richiesta usa la sessione Safari nella scheda GOG. L’endpoint account è usato dal sito e può cambiare. L’importazione riguarda la lista visibile normalmente nell’account, che può escludere titoli nascosti.
- Le liste sono salvate localmente. Ripeti l’importazione quando cambia la collezione. Il confronto usa l’AppID Steam quando disponibile direttamente nell’URL, altrimenti il titolo normalizzato. Edizioni o titoli localizzati possono essere registrati con nomi diversi.

## SoC e GPU

Nel popup scegli il SoC del dispositivo. La scelta si salva nel browser e aggiorna il riquadro già aperto. Sono disponibili Snapdragon 8 Elite (predefinito), 8 Elite Gen 5, 8 Gen 3 e 8 Gen 2. GameNative filtra per GPU: i risultati possono includere dispositivi diversi con la stessa GPU.

## GameNative

Il popup e il riquadro consultano l’API pubblica usata dalla [pagina di compatibilità](https://gamenative.app/compatibility/). La stima usa i report con FPS positivi e sceglie la fascia di 10 FPS che contiene più misurazioni. Mostra la media della fascia e quanti report la compongono sul totale delle misurazioni disponibili. A parità sceglie la fascia più bassa. Con valori sparsi mostra la media complessiva e segnala che manca una fascia ricorrente. Un singolo report viene indicato come tale.

## Licenza e sicurezza

Il codice e le icone di Game Check sono distribuiti con licenza [MIT](LICENSE). Lo ZIP include la licenza. I servizi e i marchi citati mantengono le proprie condizioni.

Per ricreare i pacchetti dai sorgenti con Python 3 e Node.js:

```sh
python3 scripts/check-package.py --target safari Game-Check-Safari.zip
python3 scripts/check-package.py --target chrome Game-Check-Chrome.zip
python3 scripts/check-package.py --target firefox Game-Check-Firefox.zip
```

Con `--verify-only`, lo stesso comando controlla che uno ZIP esistente contenga esattamente i file previsti e che il contenuto corrisponda ai sorgenti. Il controllo segnala anche variazioni dei permessi, sintassi JavaScript non valida e alcuni costrutti che richiedono revisione, come `eval` e assegnazioni a `innerHTML`.

Il workflow [Package and security checks](.github/workflows/security.yml) esegue Gitleaks sulla cronologia Git e ClamAV sul sorgente dell’estensione e sugli ZIP ricostruiti. Gli scanner sono gratuiti e girano sul runner di GitHub Actions. ClamAV scarica le firme dal proprio servizio senza inviare il pacchetto a un portale pubblico. L’esecuzione su repository privati usa la quota Actions del tuo piano. Questi controlli possono individuare segreti e malware noto, ma da soli non certificano la sicurezza del codice.

L’estensione contatta GameNative con il titolo rilevato, Steam con SteamID e chiave durante l’importazione, e GOG dalla scheda autenticata durante l’importazione. Le liste importate restano nella memoria locale dell’estensione, separata per ogni browser. L’estensione non include dipendenze JavaScript esterne.

## Raycast su macOS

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

### Importare GOG dal browser

1. Accedi alla [pagina account GOG](https://www.gog.com/account) e in Game Check per il browser scegli **Import from GOG**. Se hai già importato la libreria nel browser, puoi usare la copia esistente.
2. Nello stesso popup scegli **Copy GOG Library for Raycast**.
3. In Raycast apri **Manage Libraries**, seleziona **Manage GOG** e scegli **Import GOG from Browser**. Se nelle preferenze è selezionato un file GOG, rimuovilo per usare questo flusso.

Gli appunti contengono solo i titoli dei giochi. L’import sostituisce la copia GOG locale di Raycast.

Raycast conserva le liste separatamente dall’estensione browser. Il contenuto della pagina viene analizzato in locale. GameNative riceve il titolo del gioco e i parametri della ricerca dei report.
