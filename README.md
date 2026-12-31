# GELUK | Football Tips

Zvanični sajt GELUK za fudbalske tipove i analize.

- Adresa: https://milicapricaprice-cell.github.io/geluk/
- Baza: Supabase projekat `eglkpdgqryvchfkpswpt` (URL i javni ključ su u `config.js`)
- Admin email: milicapricaprice@gmail.com
- Tema: crvena (glavni fajl stilova je `styles.css`)

## Šta sajt radi

- Besplatni i VIP fudbalski tipovi (admin ih unosi kroz admin panel)
- Dnevni automatski predlozi (dva dnevna tipa — do 15:00 i posle 15:00, tiket, Ludi tiket i probni tip „Gol u prvom poluvremenu“) sa uspešnošću
- Analiza utakmica (3+, GG, H1 GG, nizovi, H2H, nerešeni, Under)
- VIP klub i članarine
- Nalog sa registracijom preko email-a ili broja telefona i reset lozinke
- Obaveštenja (zvonce i obaveštenja u pregledaču)
- Statistika poseta sajta
- Deljenje sajta (Facebook, Instagram, poruka, kopiranje linka)
- Kontakt forma i zahtevi za članstvo
- Prijava preko Fejsbuka (dugme postoji; provajder treba uključiti u Supabase i napraviti Facebook aplikaciju)

## Fajlovi

- `index.html` — glavna stranica i učitavanje skripti (verzije `?v=` za keš)
- `styles.css`, `analiza.css`, `kontakt.css` — stilovi
- `config.js` — Supabase URL i javni ključ, kontakt email, planovi
- `app.js`, `telefon.js`, `dnevna.js`, `analiza.js`, `obavestenja.js`, `kontakt.js`, `podeli.js`, `status.js`, `visits.js`, `autofill.js`, `facebook.js` — funkcionalnosti
- `supabase/migrations/` — SQL migracije baze (šema, RLS politike, RPC funkcije)
- `.github/workflows/deploy.yml` — objavljivanje na GitHub Pages

## Objavljivanje

Svaki push na granu `main` pokreće GitHub Actions i objavljuje sajt na GitHub Pages.

## Bezbednost

U kodu je samo javni (publishable/anon) Supabase ključ. `service_role` / secret ključ se nikada ne stavlja u sajt.

