# Game Check per Safari

Estensione per macOS. Sulle pagine di gioco riconosciute, Game Check inserisce in cima un riquadro richiudibile con lo stato delle librerie, gli FPS riportati e il dettaglio dei dispositivi. Il riquadro appare sui domini autorizzati in Safari. La verifica automatica invia a GameNative il titolo rilevato. Le liste complete dei giochi restano locali.

Apri Game Check dalla barra di Safari sulla pagina di un gioco. Il popup rileva il titolo e mostra la collezione importata e i report GameNative per Adreno 830. Puoi cambiare il titolo e ripetere la verifica. Il rilevamento usa intestazioni e metadati della pagina, quindi su una recensione, una pagina con più giochi o una localizzazione diversa può servire una correzione.

## Prova in Safari

1. In Safari → Impostazioni → Avanzate, attiva **Mostra funzionalità per sviluppatori web**.
2. In Safari → Impostazioni → Sviluppatore, scegli **Add Temporary Extension…** e seleziona la cartella `extension`, quella che contiene `manifest.json`. Puoi anche selezionare lo ZIP direttamente. Safari può chiederti di autenticarti per caricare l’estensione temporanea.
3. Apri [For The King su Fanatical](https://www.fanatical.com/en/game/for-the-king) e ricarica la pagina dopo aver concesso a Game Check l’accesso a Fanatical. Il riquadro appare in cima. Il pulsante **Game Check** apre il popup. Se il popup segnala un errore di rete per GameNative, controlla il permesso per `api.gamenative.app` nelle impostazioni dell’estensione.
4. Per configurare le librerie, espandi **Configura librerie**. La ricerca di compatibilità funziona anche senza importarle.

Safari può rimuovere l’estensione temporanea dopo 24 ore o alla chiusura dell’app. [Documentazione Apple](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

## Librerie

- **Steam**. Inserisci SteamID64 e una [chiave Web API](https://steamcommunity.com/dev/apikey). I dettagli giochi del profilo devono essere visibili all’API. Se preferisci mantenere il profilo privato o non hai una chiave, incolla la lista dei titoli. La chiave viene inviata solo alla Web API Steam per l’importazione e non viene salvata.
- **GOG**. Accedi al tuo account GOG in Safari. Sulla [pagina account](https://www.gog.com/account) apri il popup e scegli **Importa da GOG**. La richiesta usa la sessione Safari nella scheda GOG. L’endpoint account è usato dal sito e può cambiare. L’importazione riguarda la lista visibile normalmente nell’account, che può escludere titoli nascosti.
- **Epic Games Store**. Importazione facoltativa incollando un titolo per riga.
- Le liste sono salvate localmente. Ripeti l’importazione quando cambia la collezione. Il confronto usa l’AppID Steam quando disponibile direttamente nell’URL, altrimenti il titolo normalizzato. Edizioni o titoli localizzati possono essere registrati con nomi diversi.

## GameNative

Il popup consulta l’API pubblica usata dalla [pagina di compatibilità](https://gamenative.app/compatibility/), inviando il titolo cercato. I report sono della community e riportano dispositivo, store, versione dell’app, valutazione ed eventuali FPS. Il popup mette prima l’Odin 3 e tratta i valori di 0 FPS come misurazioni mancanti.

Per **For The King** sono stati osservati 13 report Adreno 830. I valori positivi andavano da 41 a 58 FPS. Un report Odin 3 indicava 58 FPS e 5/5, un altro 54 FPS e 5/5. Un report su un dispositivo Honor segnalava problemi al controller. Il numero di report e l’intervallo possono cambiare.
