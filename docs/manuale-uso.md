# Yondesk — Manuale d'uso

## Cos'è
Yondesk collega chi ha bisogno di assistenza (**assistito**) con chi la fornisce (**operatore**), per vedere e controllare lo schermo da remoto in modo sicuro. Funziona su Windows, macOS, Linux, Android, iOS e nel browser.

## Demo guidata (un solo dispositivo)
Se non hai due dispositivi, nella pagina **Demo** premi **"Guarda la demo guidata"**: parte una simulazione di ~15 secondi che mostra consenso, schermo remoto, cursore dell'operatore, chat e invio file, per capire subito come funziona una sessione.

## Avvio rapido (browser, senza installare nulla)
1. Apri la pagina **Demo** del sito su entrambi i dispositivi.
2. Sul dispositivo da assistere scegli **"Mi fanno assistenza"**: compaiono **ID** e **password**.
3. Sull'altro scegli **"Offro assistenza"**, inserisci ID e password e premi **Connetti**.
4. Sull'assistito appare la richiesta di consenso: scegli **Consenti** o **Solo visione**.
5. Il browser chiede quale schermo/scheda condividere. Durante la sessione resta visibile un **banner** in alto.

## App desktop (controllo completo)
L'app nativa (Windows, macOS, Linux) fa sia da **operatore** sia da **assistito** e abilita il controllo reale di mouse e tastiera e l'accesso non presidiato. macOS: `.dmg` per Apple Silicon (arm64) e Intel (x64).

### Farsi assistere (assistito)
1. Scarica l'app dalla pagina **Download** per il tuo sistema.
2. All'avvio, scheda **"Fatti assistere"**: l'app mostra **ID** (sempre lo stesso su quel computer) e **password sessione** (cambia a ogni sessione).
3. Comunica ID e password all'operatore. Quando arriva la richiesta la finestra di Yondesk torna in primo piano: scegli **Consenti controllo**, **Solo visione** o **Rifiuta**.
4. Per terminare: pulsante **Termina sessione** nell'app o **Termina** nel banner in alto sullo schermo.

L'app resta attiva nell'area di notifica (tray) anche a finestra chiusa: per riaprirla clicca l'icona o avvia di nuovo Yondesk. Si gestisce una sessione alla volta: se un secondo operatore prova a collegarsi vede "Dispositivo occupato".

### Offrire assistenza (operatore)
1. Apri l'app, scheda **"Offri assistenza"**.
2. Inserisci **ID** e **password** del dispositivo remoto e premi **Connetti**.
3. Si apre una finestra con lo schermo remoto: muovi il mouse, scrivi, usa scorciatoie (es. Ctrl+C), rotella e doppio clic. Il controllo parte solo se l'altra persona lo consente; in sola visione vedi lo schermo senza poter agire.
4. Pulsanti: **Appunti** (scrive sul PC remoto il testo che hai negli appunti), **Invia file**, **⇅** (elenco dei trasferimenti), schermo intero, **Termina**.

Messaggi che puoi vedere: *Password errata*, *Dispositivo non in linea*, *Richiesta rifiutata*, *Dispositivo occupato in un'altra sessione*, *Il dispositivo remoto non può condividere lo schermo* (permesso di cattura mancante).

### Primo avvio su macOS
L'app è firmata e verificata da Apple (notarizzata): trascina **Yondesk** in *Applicazioni* e aprila con un doppio clic. macOS chiede solo conferma perché è scaricata da internet.

### Disinstallazione
- **Windows**: Impostazioni → App → App installate → Yondesk → Disinstalla. La Portable si elimina cancellando il file.
- **macOS**: trascina Yondesk da *Applicazioni* nel Cestino.
- **Linux**: `sudo apt remove yondesk`; l'AppImage si elimina cancellando il file.
- **Android**: tieni premuta l'icona → Disinstalla.

Chi firma i programmi e cosa trasmette l'app: pagina **Code signing policy** del sito (`/it/firma-del-codice.html`).

### Primo avvio su Windows (app non ancora firmata)
L'app non è ancora firmata, quindi **SmartScreen** può mostrare un avviso blu ("Windows ha protetto il PC"). Non è un virus. Per aprirla: **Ulteriori informazioni → Esegui comunque**. Consiglio: usa la versione **Portable**, che gira senza installare nulla.

### Permessi di sistema
- **macOS**: per farti assistere servono *Registrazione schermo* (per mostrare lo schermo) e *Accessibilità* (per far controllare mouse e tastiera). Se mancano, l'app mostra un riquadro giallo con i pulsanti che aprono la pagina giusta di Impostazioni → Privacy e sicurezza; dopo aver attivato *Registrazione schermo* riavvia Yondesk.
- **Windows**: nessuna configurazione. Le finestre aperte "come amministratore" non si possono controllare da remoto se Yondesk non è avviato a sua volta come amministratore.
- **Linux**: l'AppImage richiede `libfuse2` (su Ubuntu 22.04 e successivi: `sudo apt install libfuse2`), poi `chmod +x Yondesk.AppImage`. Il controllo di mouse e tastiera funziona nelle sessioni X11; con Wayland è disponibile la sola visione tramite la condivisione schermo del sistema.

### Rubrica dispositivi (operatore)
Nella scheda **"Offri assistenza"** la **Rubrica** conserva i PC che segui, organizzati in **cartelle**: gruppi, sottogruppi e clienti, con tutti i livelli che servono (fino a 8). Per esempio: *Contratti › Capo d'Orlando › Studio Rossi › PC reception*.
1. **📁＋** crea una cartella: nome, cartella in cui metterla (**Dentro**) e note, per esempio referente e telefono del cliente. Passando con il mouse su una cartella compaiono **＋** (aggiunge un PC lì dentro), **📁＋** (sottocartella), **✎** (rinomina, sposta, note) e **🗑** (elimina).
2. **＋** aggiunge un PC: nome, ID, cartella, note (es. sistema operativo, stampanti) e, se vuoi, una **password**. Nel campo **Cartella** scegli dall'elenco o scrivi un percorso nuovo separando i livelli con **>**: *Clienti > Studio Rossi* crea le cartelle che mancano. Oppure spunta **Salva in rubrica** prima di premere **Connetti**.
3. Ogni cartella mostra quanti PC contiene e quanti sono **in linea**, sottocartelle comprese; il pallino verde indica i PC in linea in quel momento. Il triangolino apre e chiude la cartella (l'app ricorda la scelta).
4. **Trascina** un PC o una cartella su un'altra cartella per spostarli; trascinali nello spazio vuoto o su **Senza cartella** per toglierli dalle cartelle.
5. **Elimina cartella** (secondo clic per confermare) non elimina nessun PC: il contenuto sale di un livello. Se lì esiste già una cartella con lo stesso nome, quella spostata prende "(2)".
6. Cerca per nome, cartella, ID o note: i risultati mostrano il percorso di ogni PC.
7. **Connetti** apre subito la sessione se la password è salvata (utile con l'accesso non presidiato); altrimenti compila l'ID e chiede solo la password. **✎** modifica, **🗑** elimina (secondo clic per confermare). **Recenti** mostra gli ultimi dispositivi a cui ti sei collegato, con **★ Salva** per aggiungerli.
8. **Esporta / Importa**: salva la rubrica con le cartelle in un file JSON (senza password) per portarla su un altro computer; importandola le cartelle con lo stesso percorso si uniscono, senza doppioni.

La rubrica resta solo su quel computer: non viene inviata al server. Le password sono cifrate con la chiave del sistema operativo (Portachiavi su macOS, protezione dati su Windows, portachiavi del desktop su Linux); dove questa cifratura non è disponibile l'app non permette di salvarle. Aggiornando dalla versione 1.2.0 ogni "cliente o gruppo" già salvato diventa una cartella.

### Trasferimento file
Durante una sessione con l'app desktop i file passano direttamente tra i due computer, cifrati e senza cloud, **anche di molti GB**.
- **Operatore**: pulsante **Invia file** nella barra in alto, oppure trascina i file sullo schermo remoto.
- **Assistito**: riquadro **File** nel pannello di Yondesk, **Invia file all'operatore** oppure trascina i file nella finestra.
- In **sola visione** l'operatore non può inviare file al computer assistito; l'assistito può sempre inviarli all'operatore.
- Puoi inviarne più di uno: partono uno dopo l'altro. Per ognuno vedi avanzamento e velocità e puoi **Annullare**.
- I file ricevuti vanno nella cartella **Download/Yondesk** (se esiste già un file con lo stesso nome viene aggiunto un numero, niente sovrascritture). **Mostra nella cartella** lo apre nel Finder o in Esplora file.
- Il file viene scritto su disco mentre arriva: un trasferimento annullato o interrotto non lascia file a metà.
- La velocità dipende dalla connessione più lenta dei due lati; se la sessione passa dal relay è più bassa.
- Funziona anche con il client web (pagina Demo) in entrambe le direzioni. Le app mobile per ora non inviano né ricevono file.
- Se l'altro lato non può ricevere file (operatore collegato dall'app per telefono, o versione di Yondesk senza trasferimento file), dopo qualche secondo l'invio si ferma con **"Nessuna risposta"**, compare un avviso e il pulsante di invio si disattiva fino a fine sessione.

### Accesso non presidiato (opzionale)
Per collegarti ai tuoi PC/server senza che nessuno accetti:
1. Nell'app attiva **"Accesso non presidiato"** e imposta una **password dedicata** (min. 6 caratteri).
2. Da quel momento un operatore con ID + password dedicata si collega senza conferma manuale.
3. Durante ogni sessione resta comunque **un banner visibile** e l'icona nella tray.

## App mobile (Android e iOS)
### Offrire assistenza dal telefono
1. Scheda **"Offri assistenza"**: inserisci l'**ID** di 9 cifre e la **password** del dispositivo remoto, poi **Connetti**.
2. Quando l'altra persona accetta vedi il suo schermo. Se ha consentito il controllo, lo schermo del telefono diventa un touchpad:
   - **tocco** = clic nel punto toccato
   - **doppio tocco** = doppio clic
   - **pressione lunga** = clic con il tasto destro
   - **trascinamento** = trascina (tasto premuto)
   - icona **tastiera** in alto: scrivi testo e invia i tasti Invio, ⌫, Tab, Esc e frecce
3. **Termina** chiude la sessione.

### Farsi assistere dal telefono (Android)
1. Scheda **"Fatti assistere"** → **Ricevi assistenza**: compaiono **ID** e **password** da comunicare all'operatore.
2. Alla richiesta dell'operatore premi **Consenti**; Android chiede di autorizzare la condivisione: scegli **Tutto lo schermo** e avvia.
3. Per tutta la sessione restano visibili la barra rossa nell'app, una barra animata che conferma la condivisione in corso e una **notifica** di sistema. Puoi usare le altre app: l'operatore vede lo schermo ma non può toccarlo. **Termina** chiude la condivisione.

Su iPhone e iPad l'app funziona come operatore; la condivisione dello schermo del telefono è disponibile su Android.

## Funzioni in sessione
- **App desktop**: schermo remoto, controllo di mouse e tastiera, **invio file** in entrambe le direzioni anche di grandi dimensioni, invio degli appunti come testo, schermo intero, **rubrica dei dispositivi** con cartelle per gruppi, sottogruppi e clienti.
- **App mobile**: schermo remoto e controllo touch con tastiera.
- **Client web (pagina Demo)**: schermo remoto, cursore dell'operatore visibile all'assistito, **chat**, **invio file** diretto e cifrato in entrambe le direzioni, qualità bassa / bilanciata / alta. Dal browser non si controllano mouse e tastiera: per il controllo usa l'app.
- I diversi client si collegano tra loro: per esempio operatore dal browser o dal telefono verso un computer con l'app desktop.

## Sicurezza e privacy
- I contenuti (schermo, input, file, chat) sono **cifrati end-to-end**: il server non può vederli.
- La password è verificata sul dispositivo assistito, non dal server.
- Dopo troppi tentativi errati l'ID viene bloccato temporaneamente.
- Vedi Privacy Policy e Cookie Policy sul sito.

## Problemi comuni
| Problema | Soluzione |
|----------|-----------|
| "Dispositivo non in linea" | L'assistito non ha l'app aperta o manca connessione. |
| Schermo nero su macOS | Manca il permesso *Registrazione schermo*: attivalo e riavvia Yondesk. |
| Su macOS l'operatore vede ma non controlla | Manca il permesso *Accessibilità*. |
| L'AppImage non parte su Linux | Installa `libfuse2` e rendi eseguibile il file. |
| Android non avvia la condivisione | Nella finestra di sistema scegli *Tutto lo schermo*; se rifiuti, l'operatore vede "non può condividere lo schermo". |
| Dal telefono vedo "Assistito nel browser" e il mouse non comanda il computer | L'assistito usa la pagina demo nel browser, che per sicurezza non permette di comandare il computer: si vede lo schermo e si indica col cursore. Per il controllo completo l'assistito installa l'app Yondesk. |
| Reti aziendali o mobili che bloccano il collegamento diretto | Nessuna azione: la sessione passa in automatico dal relay di Yondesk, sempre cifrata da un capo all'altro. Può risultare un po' meno fluida. |
| Password errata ripetuta → blocco | Attendere qualche minuto e riprovare. |
| "Invia file" resta grigio | L'altro lato usa l'app per telefono, che per ora non trasferisce file, o una versione di Yondesk per computer senza trasferimento file: in questo caso aggiornala. |
| "Nessuna risposta: il dispositivo collegato non riceve file" | L'operatore è collegato dall'app per telefono o da una versione di Yondesk senza trasferimento file. Per scambiare file servono l'app per computer aggiornata o il client web su entrambi i lati. |
| Nella rubrica la password non si può salvare | Il sistema non offre la cifratura (su Linux serve il portachiavi del desktop, es. GNOME Keyring): salva la voce senza password. |
| Trasferimento interrotto | La sessione si è chiusa o la connessione è caduta: il file parziale viene eliminato, rinvialo dopo esserti ricollegato. |

---
Powered by www.simonescaffidi.it
