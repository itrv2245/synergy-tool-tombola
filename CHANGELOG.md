# Changelog — Synergy Tool Tombola

## v1.2 — 2026-12-10
### Novità
- **Premi opzionali**: dalla dashboard gestore si sceglie quali premi sono in palio (ambo, terno, quaterna, cinquina). La tombola c'è sempre.
- Regola automatica: se togli un premio, si tolgono anche tutti quelli più piccoli (senza terno niente ambo; senza quaterna niente terno e ambo; senza cinquina niente quaterna, terno e ambo). Togliere solo l'ambo non cambia gli altri. Se rimetti un premio, si rimettono anche quelli più grandi.
- I premi non in palio spariscono dal tabellone, dai telefoni dei giocatori (niente pulsante di rivendicazione) e dal monitor gestore; il server li rifiuta comunque.
- I giocatori vedono "In palio: …" mentre scelgono le cartelle.

### Note
- Come il numero di cartelle, si cambia solo in fase "Scelta cartelle" e resta valido nelle partite successive.
- Predefinito invariato: tutti i premi in palio (come la v1.1).

## v1.1 — 2026-12-10
### Novità
- **Il gestore decide quante cartelle può avere ogni giocatore** (da 1 a 4), dalla barra della dashboard gestore, prima di avviare la partita.
- Opzione **"obbligatorie (esattamente)"**: ogni giocatore deve avere esattamente quel numero di cartelle per poter confermare. Senza la spunta il numero vale come massimo.
- I telefoni dei giocatori si aggiornano in tempo reale: testo, contatore e pulsante "Prendi cartella (mancano N)".
- Se il gestore abbassa il limite, chi ha troppe cartelle perde le ultime e deve riconfermare (il gestore riceve un avviso prima di applicare).
- Nel Monitor giocatori il numero di schede è evidenziato in rosso se non rispetta il limite.
- La scelta resta valida anche nelle partite successive (fino al riavvio del programma).

### Note
- Durante la partita il limite non si può cambiare: si modifica solo in fase "Scelta cartelle".
- Predefinito invariato: fino a 4 cartelle a scelta del giocatore (come la v1.0).

## v1.0
- Prima versione: tabellone, cartelle via QR, premi in tempo reale, monitor giocatori.
