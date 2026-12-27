# Burraco: gestione tornei

Sito statico pubblicato con GitHub Pages e collegato a Supabase.

## Cosa fa

- **Giocatori**: anagrafica con nome e cognome, riutilizzabile a ogni torneo.
- **Tornei**: si scelgono i partecipanti (numero pari, almeno 4), le mani per turno (3 o 4) e i turni. I tavoli si sorteggiano subito per tutti i turni.
- **Coppie variabili o fisse**: con le fisse si indica chi gioca con chi, oppure si sorteggiano le coppie.
- **Tavolo zoppo**: se i giocatori non sono multipli di 4, due di loro giocano uno contro uno.
- **Conferma e correzioni**: prima del sorteggio si ricontrollano dati e nomi. Dopo si possono correggere i nomi dei giocatori, il nome e la data del torneo e, finché non ci sono risultati, le mani.
- **Timer del turno**: durata a scelta, Avvio, Pausa, Riprendi e Interrompi (che lo azzera). Negli ultimi 5 minuti lampeggia, alla fine suona per circa 20 secondi e continua a lampeggiare finché non si azzera. Funziona solo sul dispositivo su cui è stato avviato e, finché scorre, tiene acceso lo schermo.
- **Regole**: riassunto del [Codice di gara FIBUR 2026](https://fibur.it/codice_di_gara.php), con la stessa tabella dei victory points usata dal gestionale.
- **Montepremi**: quota giocatore meno spese, diviso fra 3, 4 o 5 vincitori con premi in euro a scelta. Le caselle vuote valgono l'importo suggerito in grigio (per 3 vincitori circa 45, 35 e 20% del montepremi, in multipli della quota o di un suo divisore, così si paga con i soldi incassati). Quello che avanza dai premi passa alle spese. Con le coppie fisse il premio va alla coppia. Chi è a pari merito divide i premi delle posizioni che occupa.
- **Stampe**: classifica, tavoli e segnapunti si aprono come PDF separati, già orientati e pronti da stampare.
- **Segnapunti**: un foglio A4 orizzontale per tavolo, con i turni affiancati e turno, tavolo, mani e nomi già compilati. Oltre i tre turni il tavolo continua su un secondo foglio.
- **Risultati**: si inseriscono i punti delle due parti, i victory points si calcolano da soli.
- **Classifica**: i victory points vanno a ogni singolo giocatore. A parità contano i punti totali.
- **Accesso con password**: gli account abilitati consultano, solo gli amministratori modificano.

## Come funziona il sorteggio

L'ordine è casuale, poi ogni turno abbina i giocatori in modo che:

| | Coppie variabili | Coppie fisse |
|---|---|---|
| Nello stesso torneo | mai due volte lo stesso compagno | mai due volte la stessa sfida fra coppie |
| Turni senza ripetizioni | giocatori − 1 | coppie − 1 (tutte le coppie, se sono dispari) |
| Tavolo zoppo | a rotazione, prima chi ci è stato meno | la coppia che resta fuori gioca al suo interno, a rotazione |

Rispetto ai tornei passati evita per quanto possibile gli stessi compagni (o le stesse sfide). Con le coppie variabili riduce anche gli avversari ripetuti, che con pochi giocatori non si possono eliminare del tutto.

## Configurazione di Supabase

1. In **SQL Editor** incolla ed esegui [`supabase/schema.sql`](supabase/schema.sql). Si può rieseguire: non cancella dati, ma sostituisce le policy di accesso delle tabelle del gestionale.
   Se il database esiste già da prima del montepremi, basta [`supabase/montepremi.sql`](supabase/montepremi.sql).
2. In **Authentication > Users** crea il tuo utente con email e password.
3. In **SQL Editor** rendilo amministratore:
   ```sql
   update public.profiles set role = 'admin', approved = true where email = 'LA-TUA-EMAIL';
   ```
4. In `config.js` servono l'URL del progetto (`https://….supabase.co`, non l'indirizzo del sito) e la chiave publishable. Mai la chiave `service_role`.

Gli altri account si creano allo stesso modo da **Authentication > Users** e si abilitano dalla scheda **Utenti** del sito.

## Victory points

- 3 mani: 0–50 = 10-10, 55–150 = 11-9, … oltre 1500 = 20-0.
- 4 mani: 0–100 = 10-10, 105–300 = 11-9, … oltre 2000 = 20-0.

Le soglie sono in `punteggi.js`. Fonti: [Codice di Gara Unico, art. 17](https://www.federazionegiocoburraco.it/Files/Documenti/c-CodiceDiGara-Gennaio2018.pdf?v=3) e [Codice di Gara FIBur 2018](https://www.burraconetwork.com/file/fibur/upload_documenti/SnVefFErck87PTNcUSxHW3JSLWcI.pdf).

## Prove

```
node --test tests/*.test.js
```

## Componenti di terzi

[jsPDF](https://github.com/parallax/jsPDF) 4.2.1, licenza MIT, incluso in `vendor/`.

Rokkitt e Alegreya Sans, licenza SIL Open Font License 1.1, inclusi in `fonts/`.
