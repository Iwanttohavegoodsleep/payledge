# The online app

The app runs on Vercel, and the database, sign-in and photos on Supabase, both on free plans. Only the owner of the repo has access. Local work and GitHub's checks never use the online database.

## Update the app

A merge into `main` puts the app online by itself, once Vercel is connected to GitHub. To do it by hand, from a clean and up to date `main`:

    npx vercel deploy --prod

## Update the database

A migration never runs by itself. The app that is live must work before and after it.

1. Merge the PR, and update `main` on your computer.
2. See what would run. The answer must name the project `payledge` and only the migrations you expect:

        npx supabase db push --dry-run --remote=<project ref>

3. **The migration only adds something:** run it first, then update the app.
   **It removes something:** update the app first, and check that it works. Then run the migration.
4. Run it, with the same command without `--dry-run`.
5. Open the app, sign in and scan a made-up receipt.

The free plan has no backups to go back to. Before a migration that deletes data, save a copy outside the repo, because it holds real data:

    npx supabase db dump --data-only -f <file> --remote=<project ref>

A migration can't be undone. Fix a mistake with a new one.

## Update the settings

The sign-in and email settings are in `supabase/config.jsonc`, under `remotes.production`, and the emails in `supabase/templates/`:

    npx supabase config push --remote=<project ref>

The email password is only in the Supabase dashboard. Check after a push that emails still arrive.

## Keys

`.env.example` lists them. They are set in Vercel, for production only. After changing one, deploy again.

`vercel link` and `vercel env pull` overwrite `.env.local`. Copy it first.

## Limits

| What | Limit |
| --- | --- |
| Photos the AI reads | 100 a day for the whole app (`AI_READS_PER_DAY`) |
| Sign-ins | 300 in 5 minutes for the whole app, because all of them reach Supabase from our server |
| Emails | 100 an hour, and Gmail has its own daily limit |
| Photos | deleted once a day, when they are older than 7 days |
