# Burraco — Gestione tornei (versione iniziale)

Web app statica pubblicabile su GitHub Pages e collegata a Supabase.

## Cosa include questa prima versione
- Accesso email/password tramite Supabase Auth.
- Ruolo amministratore unico e utenti consultazione.
- Approvazione/sospensione account dall'area amministratore.
- Anagrafica giocatori.
- Creazione tornei a coppie (2 contro 2) o individuali (1 contro 1).
- Scelta di 3 o 4 smazzate.
- Generazione di tavoli con segnalazione dei partecipanti in riposo.
- Inserimento MP finali e conversione automatica in VP.
- Classifica aggregata e stampa della pagina torneo.

## 1. Creare il progetto Supabase
1. Crea un progetto su https://supabase.com/.
2. Apri **SQL Editor** e incolla/esegui `supabase/schema.sql`.
3. In **Authentication > Providers > Email**, abilita Email.
4. In **Authentication > URL Configuration**, inserisci l'URL GitHub Pages del sito come Site URL e Redirect URL.
5. In **Authentication > Users**, crea il primo utente amministratore con email e password.
6. In SQL Editor esegui, sostituendo l'UUID:
   ```sql
   update public.profiles
   set role = 'admin', approved = true
   where id = 'UUID-DEL-PRIMO-UTENTE';
   ```
7. Copia Project URL e anon/publishable key da **Project Settings > API**.

## 2. Configurare il frontend
Apri `config.js` e sostituisci:
- `https://TUO-PROGETTO.supabase.co`
- `INSERISCI_LA_CHIAVE_ANON`

Non inserire mai la chiave `service_role` nel sito.

## 3. Pubblicare su GitHub Pages
1. Crea un repository GitHub (es. `gestionale-burraco`).
2. Carica tutti i file mantenendo la cartella `supabase`.
3. In **Settings > Pages**, scegli la pubblicazione dal branch `main`, root `/`.
4. Attendi la pubblicazione e aggiungi l'URL del sito a Supabase Auth URL Configuration.

## 4. Abilitare gli utenti
Gli utenti possono registrarsi dalla schermata di login? In questa versione gli account vanno creati dall'amministratore in Supabase **Authentication > Users > Add user**. Il profilo viene creato automaticamente e nasce non approvato. L'amministratore può poi abilitarlo/sospenderlo dalla scheda **Utenti**.

> Nota: per un flusso di registrazione autonoma con approvazione, va aggiunto un modulo di registrazione. La gestione degli account già creati è presente nell'interfaccia.

## Regole VP incluse
Le tabelle implementate sono quelle del Codice di Gara Unico:
- 3 smazzate: 0–50 = 10-10; 55–150 = 11-9; ...; 1505+ = 20-0.
- 4 smazzate: 0–100 = 10-10; 105–300 = 11-9; ...; 2005+ = 20-0.
- Per 1 contro 1 viene riutilizzata la stessa tabella delle coppie, secondo l'indicazione concordata.

Fonti regolamentari:
- Codice di Gara Unico, art. 17: https://www.federazionegiocoburraco.it/Files/Documenti/c-CodiceDiGara-Gennaio2018.pdf?v=3
- Codice di Gara FIBur, edizione marzo 2018: https://www.burraconetwork.com/file/fibur/upload_documenti/SnVefFErck87PTNcUSxHW3JSLWcI.pdf

## Limiti da completare nella prossima iterazione
- Algoritmo di rotazione/abbinamento dei turni: attualmente casuale, non ancora un sistema Mitchell/Danese né garantisce l'assenza di ripetizioni.
- Gestione dettagliata del numero dispari/non multiplo di 4 e dei riposi: al momento i partecipanti eccedenti il multiplo del formato vengono messi in riposo.
- Cartellini di tavolo in formato stampa dedicato.
- Gestione correzioni, penalità, abbandoni e punteggi arbitrali.
- Il risultato inserito è il totale MP della partita per ciascun lato; non è ancora un dettaglio per singola smazzata.
- La classifica è una prima aggregazione VP/MP e dovrà essere confermata rispetto al formato di torneo scelto.

Questa è una base funzionante da collaudare, non ancora una versione definitiva per tornei ufficiali.
