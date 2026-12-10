# 🎱 Synergy Tool Tombola

**Tombola digitale con tabellone, cartelle via QR e premi in tempo reale**

![Versione](https://img.shields.io/badge/versione-1.2-2a9db5) ![Licenza](https://img.shields.io/badge/licenza-MIT-12455f) ![Gratis](https://img.shields.io/badge/prezzo-gratis-2fd27f)

**Parte della suite gratuita [Synergy Tool](https://synergytool.it)**

La tombola italiana, digitale e in tempo reale: il gestore proietta il **tabellone** ed estrae i numeri, i giocatori prendono le **cartelle** dal telefono inquadrando un **QR code**, e rivendicano **ambo, terno, quaterna, cinquina e tombola**. Niente app da installare, niente cartelle di carta, niente costi.

## ✨ Funzioni

**Giocatore (smartphone)**
- Entra con un QR code (una volta sola, resta registrato tra una partita e l'altra)
- Prende le sue **cartelle** (da 1 a 4, come deciso dal gestore), può eliminarle e sostituirle, poi **conferma**
- I numeri estratti **si evidenziano da soli** sulle cartelle
- Rivendica i premi con un tocco: **ambo, terno, quaterna, cinquina, tombola**
- Festa a schermo quando vince

**Gestore (PC)**
- **Tabellone** da proiettare (numeri 1–90, ultimo numero in grande, premi, QR)
- **Premi in palio a scelta**: ambo, terno, quaterna e cinquina si possono togliere (la tombola c'è sempre). Senza un premio spariscono anche quelli più piccoli
- **Numero di cartelle per giocatore** scelto dal gestore (da 1 a 4): come limite massimo oppure **obbligatorio** (esattamente quel numero)
- Estrazione casuale con un clic, "annulla ultimo", termina/nuova partita
- **Monitor giocatori opzionale** (secondo pannello): nomi collegati, quante cartelle hanno, quanti numeri hanno preso e le spie di chi ha fatto ogni premio

**Regole**
- Cartelle **tutte diverse** tra i giocatori, valide (3×9, 15 numeri)
- **Più vincitori consentiti** per ogni premio, anche in simultanea
- Tra una partita e l'altra ognuno può tenere, togliere o sostituire le cartelle **senza riscansionare il QR**

## 🚀 Come usarla

### Sul PC del locale (Wi-Fi)
1. Installa [Node.js](https://nodejs.org) (versione LTS)
2. Scarica lo zip ed estrailo
3. Collega il PC al Wi-Fi del locale
4. Doppio clic su **`AVVIA-TOMBOLA.bat`**
5. Si apre la dashboard gestore (PIN predefinito `1234`), apri **"Apri tabellone"** sul proiettore
6. I giocatori inquadrano il QR (telefoni sullo stesso Wi-Fi)

### Online gratis (senza Wi-Fi nel locale)
Pubblicala su [Render](https://render.com) (piano gratuito): indirizzo fisso, QR stampato una volta, i giocatori usano i dati mobili. Imposta `ADMIN_PIN` nelle variabili d'ambiente.

## 🔗 Indirizzi

| Pagina | Indirizzo |
|---|---|
| Giocatori | `/` |
| Gestore | `/admin` |
| Tabellone da proiettare | `/tabellone` |

## ⚙️ Impostazioni (variabili d'ambiente)

| Variabile | Predefinito | Descrizione |
|---|---|---|
| `ADMIN_PIN` | `1234` | PIN della dashboard gestore |
| `PORT` | `3000` | Porta del server |
| `PUBLIC_URL` | *(auto su Render)* | Indirizzo pubblico nel QR |
| `DONATE_URL` | `https://paypal.me/RenatoSynergyTool` | Link "Offri un caffè" |

I dati stanno **solo in memoria**: pensata per la singola serata, alla chiusura si azzera tutto.

## ❤️ Sostieni il progetto

Gratis e open source (MIT). Se ti è utile sono contento e se mi offri un caffè ancor di più: [paypal.me/RenatoSynergyTool](https://paypal.me/RenatoSynergyTool)

Creato da **Renato** · Synergy Tool
