# Yondesk – regole di progetto

- Slug: `yondesk` (GitHub `simonescaffidi/yondesk`, progetto Railway `yondesk`).
- Segui la skill **stack-standard** di Simone per ogni modifica.
- Stack: `server/` Node 20 + Express 4 + ws (signaling WebRTC, sito IT/EN, web client), nessun DB e nessun dato salvato: l'ID di un dispositivo si calcola dalla sua chiave (`idForKey`), quindi resta uguale dopo ogni deploy;
  `agent-desktop/` Electron (release via GitHub Actions su tag `v*`, non pubblicare release senza ok di Simone);
  `mobile/` Flutter 3.50 (build in CI).
- Deploy: push su `main` → deploy automatico Railway del server (`server/Dockerfile`). Healthcheck `GET /health`.
  Lavora su branch + Pull Request: il merge su `main` va in produzione.
- Email: API Brevo (`server/src/mailer.js`); SMTP solo come fallback temporaneo finché `BREVO_API_KEY` non è su Railway.
- Alert (regola fissa): ogni errore (crash, 5xx, integrazioni) manda una mail a `ALERT_EMAIL` (info@simonescaffidi.it)
  tramite `server/src/alerts.js`. Prova: `GET /api/alert-test?token=ALERT_TEST_TOKEN`. Monitor esterno: servizio Railway centrale `uptime-monitor` (nessun workflow nel repo).
- Manuale e sito sempre allineati: a ogni nuova funzione o modifica visibile aggiorna `docs/manuale-uso.md`
  e le pagine del sito `server/public/it` + `server/public/en`.
- Test: `cd server && npm test`, `cd agent-desktop && npm test`. Test reali delle app (obbligatori prima di pubblicare):
  `agent-desktop/test/e2e/run.js` (desktop), `web.js` (client web + interoperabilità), `mobile/tool/e2e_*.sh` (mobile; con `mobile-peer.js host-desktop` il PC prova anche a inviare un file al telefono e deve fermarsi con "Nessuna risposta").
  Il workflow `Test app` li esegue su Windows, macOS, Linux, emulatore Android e simulatore iOS; le release partono solo
  se è verde per lo stesso commit. Non dichiarare "funziona" un'app senza averla provata in una sessione reale.
- Trasferimento file (protocollo v2 in `server/public/js/yondesk.js`, copiato identico in `agent-desktop/src/renderer/yondesk.js`): offer → blocchi binari (256 KB se `maxMessageSize` lo consente, altrimenti 64 KB) → eof; il destinatario risponde subito all'offerta con `ack` n=0, poi conferma con `ack` ogni MB e `done`. Mai più di 8 MB non confermati. Se l'altro lato non risponde mai (app mobile, versioni vecchie) il mittente si ferma con motivo `noreply` dopo 15 s (`YONDESK_NOREPLY_MS` solo nei test) e disattiva l'invio. L'app desktop scrive su disco in Download/Yondesk (`.part` rinominato a fine file). Il canale `file` lo apre l'assistito. Test: `server/test/filetransfer.test.js` + e2e.
- Rubrica dispositivi (app desktop): solo locale (electron-store chiavi `book` e `bookFolders`, `src/book.js`; funzioni pure condivise con la finestra in `src/renderer/book-tree.js`), cartelle annidate fino a 8 livelli (gruppo › sottogruppo › cliente), nomi unici tra cartelle sorelle, eliminare una cartella sposta il contenuto su di un livello. Il campo `group` di ogni voce è il percorso testuale, ricalcolato a ogni salvataggio: serve alla migrazione dalla 1.2.0 e ai file esportati. Password cifrate con `safeStorage` e mai esportate; stato in linea via messaggio `presence` del signaling (max 300 ID, una richiesta ogni 3 s).
- Protocollo WebRTC: è sempre l'assistito ad aprire video e canali dati e a fare l'offerta; l'operatore risponde soltanto.
  Sull'assistito l'ordine è cattura → peer → `accept` → offerta. Vale per desktop, web e mobile.
- `mobile/android` e `mobile/ios` sono versionate (id `it.simonescaffidi.yondesk`): non rigenerarle con `flutter create`.
- Relay TURN: servizio Railway `turn` (cartella `turn/`, coturn solo TCP dietro TCP Proxy). `TURN_SECRET` uguale su `turn` e `yondesk`,
  `TURN_URLS` sul server. Prova: connessione con `iceTransportPolicy: 'relay'` usando `/api/ice`.
- Railway: tutti i servizi in Europa (`europe-west4`).
- iOS: il workflow `iOS su TestFlight` (`.github/workflows/ios-testflight.yml`) firma con la chiave API App Store Connect e carica la build su TestFlight;
  aumenta il numero di build in `mobile/pubspec.yaml` a ogni caricamento.
- Firma del codice: la pagina `Code signing policy` del sito (`firma-del-codice.html` / `code-signing-policy.html`), la sezione del README,
  la pagina Download e il manuale vanno tenuti allineati a chi firma davvero. Windows oggi non è firmato: SignPath Foundation ha respinto
  la domanda il 29/12/2026 perché il progetto è ancora poco conosciuto (si può ripresentare con più stelle, articoli e menzioni indipendenti);
  alternative: abbonamento SignPath a pagamento o un altro certificato. Non scrivere "firmato" per Windows finché non lo è.
