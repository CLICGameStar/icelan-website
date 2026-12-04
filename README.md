## Installation

clone the project and then

```bash
#install submodules
git submodule update --init --recursive

#install npm packages
npm i
```

### Boot everything up

docker compose up

### Load and populate directus

```bash
directus-config/load.sh
directus-config/populate.sh
```

Open [http://localhost](http://localhost) with your browser to see the website and [https://localhost/directus](https://localhost/directus) to see the Directus.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

## Tournaments, speedruns and brackets (Discord bot)

### Life of a tournament

1. `/create_tournament`, players `/register` + `/confirm` (unconfirmed teams are removed at the start)
2. `/start_tournament format:…` (draw and matches are generated)
3. results come in (see below)
4. `/end_tournament`: stores the **final ranking**, which becomes visible to everyone (`/tournament_info`, `/bracket`, site), gives the **points** (shown to Staff and server admins) and announces the result. Nothing is official before that. It refuses to run while matches are missing, and can be run again after a correction.

### Testing the bot

`database/seed.sql` is applied at every start when `NODE_ENV=development` (it is idempotent), unless `/clear_database` has disabled the seed for that database. It creates fake players, points scales and open tournament examples, including `seed-pools` (start with `/start_tournament tournoi:seed-pools format:pool_and_final poules:2 qualifies_par_poule:2` for two round-robin pools feeding a four-player final bracket), plus finished and speedrun examples. **Replace the six `TESTER_*` values at the top with your Discord accounts**, then delete the database file. Removing the database file also re-enables development seeding after a clear.

Quick check of all the logic on a throwaway DB: `DATABASE_FILE=:memory: npx tsx database/smoke-test.ts`
Check database backup, reset and development restart behavior: `npx tsx database/clear-test.ts`

### Discord command guides

- [Participant guide](./README-participants.md)
- [Admin guide](./README-admins.md)
