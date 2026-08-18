-- =============================================================================
-- Migration 0002 — reference data seed
--
-- This seeds ONLY reference/canonical data: the provider list and the canonical
-- sport / competition / team / venue dictionaries used by the event matching
-- engine. It deliberately contains no products, prices or packages — those may
-- only ever come from a real scrape.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Providers
-- -----------------------------------------------------------------------------

insert into providers (slug, display_name, display_name_he, base_url, is_benchmark, implemented, notes) values
  ('issta',       'ISSTA Sport',       'איסתא ספורט',      'https://www.issta.co.il',        true,  false, 'Benchmark provider'),
  ('goalzo',      'Goalzo',            'גולזו',             'https://www.goalzo.co.il',       false, false, null),
  ('tiktik',      'TikTik',            'טיקטיק',            'https://www.tiktik-online.co.il',false, false, null),
  ('arena',       'Arena Tickets',     'ארנה טיקטס',        'https://www.arenatickets.co.il', false, false, null),
  ('tikitaka',    'TikiTaka',          'טיקי טאקה',         'https://www.ti-ki.com',          false, false, null),
  ('livetickets', 'LiveTickets',       'לייב טיקטס',        'https://www.livetickets.co.il',  false, false, null),
  ('ticketingo',  'Ticketingo',        'טיקטינגו',          'https://www.ticketingo.co.il',   false, false, null),
  ('imtickets',   'IMTickets',         'איי אם טיקטס',      'https://www.imtickets.co.il',    false, false, null),
  ('globalsport', 'Global Sport',      'גלובל ספורט',       'https://www.globalsport.co.il',  false, false, null),
  ('wallatours',  'Walla Tours Sport', 'וואלה טורס ספורט',  'https://www.wallatours.co.il',   false, false, null)
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Sports
-- -----------------------------------------------------------------------------

insert into sports (slug, name_en, name_he) values
  ('football',   'Football',   'כדורגל'),
  ('basketball', 'Basketball', 'כדורסל'),
  ('tennis',     'Tennis',     'טניס'),
  ('motorsport', 'Motorsport', 'מוטורספורט'),
  ('nfl',        'American Football', 'פוטבול'),
  ('boxing',     'Boxing',     'אגרוף'),
  ('other',      'Other',      'אחר')
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Competitions
-- -----------------------------------------------------------------------------

insert into competitions (slug, sport_id, name_en, name_he, country)
select v.slug, s.id, v.name_en, v.name_he, v.country
from (values
  ('la_liga',            'football',   'La Liga',              'לה ליגה',              'Spain'),
  ('premier_league',     'football',   'Premier League',       'ליגה אנגלית',          'England'),
  ('serie_a',            'football',   'Serie A',              'סריה A',               'Italy'),
  ('bundesliga',         'football',   'Bundesliga',           'בונדסליגה',            'Germany'),
  ('ligue_1',            'football',   'Ligue 1',              'ליגה צרפתית',          'France'),
  ('champions_league',   'football',   'UEFA Champions League','ליגת האלופות',         null),
  ('europa_league',      'football',   'UEFA Europa League',   'ליגה האירופית',        null),
  ('conference_league',  'football',   'UEFA Conference League','ליגת הקונפרנס',       null),
  ('copa_del_rey',       'football',   'Copa del Rey',         'גביע המלך',            'Spain'),
  ('fa_cup',             'football',   'FA Cup',               'גביע האנגלי',          'England'),
  ('efl_cup',            'football',   'EFL Cup',              'גביע הליגה האנגלי',    'England'),
  ('coppa_italia',       'football',   'Coppa Italia',         'גביע איטליה',          'Italy'),
  ('eredivisie',         'football',   'Eredivisie',           'ארדיוויזי',            'Netherlands'),
  ('primeira_liga',      'football',   'Primeira Liga',        'ליגה פורטוגלית',       'Portugal'),
  ('nba',                'basketball', 'NBA',                  'NBA',                  'USA'),
  ('euroleague',         'basketball', 'EuroLeague',           'יורוליג',              null),
  ('formula_1',          'motorsport', 'Formula 1',            'פורמולה 1',            null),
  ('motogp',             'motorsport', 'MotoGP',               'מוטו GP',              null),
  ('nfl',                'nfl',        'NFL',                  'NFL',                  'USA'),
  ('atp',                'tennis',     'ATP Tour',             'ATP',                  null),
  ('grand_slam',         'tennis',     'Grand Slam',           'גראנד סלאם',           null)
) as v(slug, sport_slug, name_en, name_he, country)
join sports s on s.slug = v.sport_slug
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Cities
-- -----------------------------------------------------------------------------

insert into cities (slug, name_en, name_he, country) values
  ('barcelona',   'Barcelona',    'ברצלונה',        'Spain'),
  ('madrid',      'Madrid',       'מדריד',          'Spain'),
  ('seville',     'Seville',      'סביליה',         'Spain'),
  ('valencia',    'Valencia',     'ולנסיה',         'Spain'),
  ('bilbao',      'Bilbao',       'בילבאו',         'Spain'),
  ('london',      'London',       'לונדון',         'England'),
  ('manchester',  'Manchester',   'מנצ׳סטר',        'England'),
  ('liverpool',   'Liverpool',    'ליברפול',        'England'),
  ('newcastle',   'Newcastle',    'ניוקאסל',        'England'),
  ('birmingham',  'Birmingham',   'ברמינגהם',       'England'),
  ('milan',       'Milan',        'מילאנו',         'Italy'),
  ('rome',        'Rome',         'רומא',           'Italy'),
  ('turin',       'Turin',        'טורינו',         'Italy'),
  ('naples',      'Naples',       'נאפולי',         'Italy'),
  ('munich',      'Munich',       'מינכן',          'Germany'),
  ('dortmund',    'Dortmund',     'דורטמונד',       'Germany'),
  ('berlin',      'Berlin',       'ברלין',          'Germany'),
  ('paris',       'Paris',        'פריז',           'France'),
  ('amsterdam',   'Amsterdam',    'אמסטרדם',        'Netherlands'),
  ('lisbon',      'Lisbon',       'ליסבון',         'Portugal'),
  ('porto',       'Porto',        'פורטו',          'Portugal'),
  ('istanbul',    'Istanbul',     'איסטנבול',       'Turkey'),
  ('athens',      'Athens',       'אתונה',          'Greece'),
  ('belgrade',    'Belgrade',     'בלגרד',          'Serbia')
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Venues
-- -----------------------------------------------------------------------------

insert into venues (slug, name_en, name_he, city_id, country)
select v.slug, v.name_en, v.name_he, c.id, v.country
from (values
  ('camp_nou',            'Spotify Camp Nou',        'קאמפ נואו',             'barcelona',  'Spain'),
  ('santiago_bernabeu',   'Santiago Bernabéu',       'סנטיאגו ברנבאו',        'madrid',     'Spain'),
  ('metropolitano',       'Riyadh Air Metropolitano','מטרופוליטנו',           'madrid',     'Spain'),
  ('old_trafford',        'Old Trafford',            'אולד טראפורד',          'manchester', 'England'),
  ('etihad',              'Etihad Stadium',          'אצטדיון אתיחאד',        'manchester', 'England'),
  ('anfield',             'Anfield',                 'אנפילד',                'liverpool',  'England'),
  ('emirates',            'Emirates Stadium',        'אצטדיון האמירויות',     'london',     'England'),
  ('stamford_bridge',     'Stamford Bridge',         'סטמפורד ברידג׳',        'london',     'England'),
  ('tottenham_stadium',   'Tottenham Hotspur Stadium','אצטדיון טוטנהאם',      'london',     'England'),
  ('san_siro',            'San Siro',                'סן סירו',               'milan',      'Italy'),
  ('olimpico',            'Stadio Olimpico',         'אולימפיקו',             'rome',       'Italy'),
  ('allianz_stadium',     'Allianz Stadium',         'אליאנץ סטדיום',         'turin',      'Italy'),
  ('maradona',            'Stadio Diego Armando Maradona','מארדונה',          'naples',     'Italy'),
  ('allianz_arena',       'Allianz Arena',           'אליאנץ ארנה',           'munich',     'Germany'),
  ('signal_iduna_park',   'Signal Iduna Park',       'סיגנל אידונה פארק',     'dortmund',   'Germany'),
  ('parc_des_princes',    'Parc des Princes',        'פארק דה פראנס',         'paris',      'France'),
  ('johan_cruijff_arena', 'Johan Cruijff ArenA',     'יוהאן קרויף ארנה',      'amsterdam',  'Netherlands'),
  ('estadio_da_luz',      'Estádio da Luz',          'אשטדיו דה לוז',         'lisbon',     'Portugal'),
  ('estadio_do_dragao',   'Estádio do Dragão',       'אשטדיו דו דראגאו',      'porto',      'Portugal')
) as v(slug, name_en, name_he, city_slug, country)
join cities c on c.slug = v.city_slug
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Teams
-- -----------------------------------------------------------------------------

insert into teams (slug, canonical_key, name_en, name_he, sport_id, country, home_venue_id)
select
  v.slug,
  upper(v.slug),
  v.name_en,
  v.name_he,
  s.id,
  v.country,
  ven.id
from (values
  ('barcelona',        'FC Barcelona',        'ברצלונה',          'football', 'Spain',       'camp_nou'),
  ('real_madrid',      'Real Madrid CF',      'ריאל מדריד',       'football', 'Spain',       'santiago_bernabeu'),
  ('atletico_madrid',  'Atlético Madrid',     'אתלטיקו מדריד',    'football', 'Spain',       'metropolitano'),
  ('sevilla',          'Sevilla FC',          'סביליה',           'football', 'Spain',       null),
  ('valencia',         'Valencia CF',         'ולנסיה',           'football', 'Spain',       null),
  ('athletic_bilbao',  'Athletic Bilbao',     'אתלטיק בילבאו',    'football', 'Spain',       null),
  ('real_betis',       'Real Betis',          'ריאל בטיס',        'football', 'Spain',       null),
  ('villarreal',       'Villarreal CF',       'ויאריאל',          'football', 'Spain',       null),
  ('manchester_united','Manchester United',   'מנצ׳סטר יונייטד',  'football', 'England',     'old_trafford'),
  ('manchester_city',  'Manchester City',     'מנצ׳סטר סיטי',     'football', 'England',     'etihad'),
  ('liverpool',        'Liverpool FC',        'ליברפול',          'football', 'England',     'anfield'),
  ('arsenal',          'Arsenal FC',          'ארסנל',            'football', 'England',     'emirates'),
  ('chelsea',          'Chelsea FC',          'צ׳לסי',            'football', 'England',     'stamford_bridge'),
  ('tottenham',        'Tottenham Hotspur',   'טוטנהאם',          'football', 'England',     'tottenham_stadium'),
  ('newcastle',        'Newcastle United',    'ניוקאסל',          'football', 'England',     null),
  ('aston_villa',      'Aston Villa',         'אסטון וילה',       'football', 'England',     null),
  ('west_ham',         'West Ham United',     'ווסטהאם',          'football', 'England',     null),
  ('everton',          'Everton FC',          'אברטון',           'football', 'England',     null),
  ('ac_milan',         'AC Milan',            'מילאן',            'football', 'Italy',       'san_siro'),
  ('inter_milan',      'Inter Milan',         'אינטר',            'football', 'Italy',       'san_siro'),
  ('juventus',         'Juventus FC',         'יובנטוס',          'football', 'Italy',       'allianz_stadium'),
  ('as_roma',          'AS Roma',             'רומא',             'football', 'Italy',       'olimpico'),
  ('lazio',            'SS Lazio',            'לאציו',            'football', 'Italy',       'olimpico'),
  ('napoli',           'SSC Napoli',          'נאפולי',           'football', 'Italy',       'maradona'),
  ('bayern_munich',    'Bayern Munich',       'באיירן מינכן',     'football', 'Germany',     'allianz_arena'),
  ('borussia_dortmund','Borussia Dortmund',   'בורוסיה דורטמונד', 'football', 'Germany',     'signal_iduna_park'),
  ('psg',              'Paris Saint-Germain', 'פ.ס.ז׳',           'football', 'France',      'parc_des_princes'),
  ('ajax',             'AFC Ajax',            'איאקס',            'football', 'Netherlands', 'johan_cruijff_arena'),
  ('benfica',          'SL Benfica',          'בנפיקה',           'football', 'Portugal',    'estadio_da_luz'),
  ('porto',            'FC Porto',            'פורטו',            'football', 'Portugal',    'estadio_do_dragao'),
  ('galatasaray',      'Galatasaray',         'גלאטסראיי',        'football', 'Turkey',      null),
  ('fenerbahce',       'Fenerbahçe',          'פנרבחצ׳ה',         'football', 'Turkey',      null),
  ('olympiacos',       'Olympiacos',          'אולימפיאקוס',      'football', 'Greece',      null),
  ('red_star',         'Red Star Belgrade',   'הכוכב האדום',      'football', 'Serbia',      null)
) as v(slug, name_en, name_he, sport_slug, country, venue_slug)
join sports s on s.slug = v.sport_slug
left join venues ven on ven.slug = v.venue_slug
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Team aliases
--
-- alias_normalized must match the output of normalizeAlias() in
-- src/domain/normalize/text.ts: lowercase, diacritics stripped, punctuation and
-- Hebrew geresh removed, whitespace collapsed.
-- -----------------------------------------------------------------------------

insert into team_aliases (team_id, alias, alias_normalized, language)
select t.id, v.alias, v.alias_norm, v.lang
from (values
  ('barcelona',        'Barcelona',            'barcelona',          'en'),
  ('barcelona',        'FC Barcelona',         'fc barcelona',       'en'),
  ('barcelona',        'FCB',                  'fcb',                'en'),
  ('barcelona',        'Barca',                'barca',              'en'),
  ('barcelona',        'ברצלונה',              'ברצלונה',            'he'),
  ('barcelona',        'ברסה',                 'ברסה',               'he'),
  ('real_madrid',      'Real Madrid',          'real madrid',        'en'),
  ('real_madrid',      'Real Madrid CF',       'real madrid cf',     'en'),
  ('real_madrid',      'ריאל מדריד',           'ריאל מדריד',         'he'),
  ('real_madrid',      'ריאל',                 'ריאל',               'he'),
  ('atletico_madrid',  'Atletico Madrid',      'atletico madrid',    'en'),
  ('atletico_madrid',  'Atlético de Madrid',   'atletico de madrid', 'en'),
  ('atletico_madrid',  'אתלטיקו מדריד',        'אתלטיקו מדריד',      'he'),
  ('sevilla',          'Sevilla',              'sevilla',            'en'),
  ('sevilla',          'סביליה',               'סביליה',             'he'),
  ('valencia',         'Valencia',             'valencia',           'en'),
  ('valencia',         'ולנסיה',               'ולנסיה',             'he'),
  ('athletic_bilbao',  'Athletic Club',        'athletic club',      'en'),
  ('athletic_bilbao',  'אתלטיק בילבאו',        'אתלטיק בילבאו',      'he'),
  ('real_betis',       'Betis',                'betis',              'en'),
  ('real_betis',       'ריאל בטיס',            'ריאל בטיס',          'he'),
  ('villarreal',       'Villarreal',           'villarreal',         'en'),
  ('villarreal',       'ויאריאל',              'ויאריאל',            'he'),
  ('manchester_united','Manchester United',    'manchester united',  'en'),
  ('manchester_united','Man United',           'man united',         'en'),
  ('manchester_united','Man Utd',              'man utd',            'en'),
  ('manchester_united','מנצ׳סטר יונייטד',      'מנצסטר יונייטד',     'he'),
  ('manchester_city',  'Manchester City',      'manchester city',    'en'),
  ('manchester_city',  'Man City',             'man city',           'en'),
  ('manchester_city',  'מנצ׳סטר סיטי',         'מנצסטר סיטי',        'he'),
  ('liverpool',        'Liverpool',            'liverpool',          'en'),
  ('liverpool',        'LFC',                  'lfc',                'en'),
  ('liverpool',        'ליברפול',              'ליברפול',            'he'),
  ('arsenal',          'Arsenal',              'arsenal',            'en'),
  ('arsenal',          'ארסנל',                'ארסנל',              'he'),
  ('chelsea',          'Chelsea',              'chelsea',            'en'),
  ('chelsea',          'צ׳לסי',                'צלסי',               'he'),
  ('tottenham',        'Tottenham',            'tottenham',          'en'),
  ('tottenham',        'Spurs',                'spurs',              'en'),
  ('tottenham',        'טוטנהאם',              'טוטנהאם',            'he'),
  ('newcastle',        'Newcastle',            'newcastle',          'en'),
  ('newcastle',        'ניוקאסל',              'ניוקאסל',            'he'),
  ('aston_villa',      'Aston Villa',          'aston villa',        'en'),
  ('aston_villa',      'אסטון וילה',           'אסטון וילה',         'he'),
  ('west_ham',         'West Ham',             'west ham',           'en'),
  ('west_ham',         'ווסטהאם',              'ווסטהאם',            'he'),
  ('everton',          'Everton',              'everton',            'en'),
  ('everton',          'אברטון',               'אברטון',             'he'),
  ('ac_milan',         'Milan',                'milan',              'en'),
  ('ac_milan',         'AC Milan',             'ac milan',           'en'),
  ('ac_milan',         'מילאן',                'מילאן',              'he'),
  ('inter_milan',      'Inter',                'inter',              'en'),
  ('inter_milan',      'Internazionale',       'internazionale',     'en'),
  ('inter_milan',      'אינטר',                'אינטר',              'he'),
  ('juventus',         'Juventus',             'juventus',           'en'),
  ('juventus',         'Juve',                 'juve',               'en'),
  ('juventus',         'יובנטוס',              'יובנטוס',            'he'),
  ('as_roma',          'Roma',                 'roma',               'en'),
  ('as_roma',          'רומא',                 'רומא',               'he'),
  ('lazio',            'Lazio',                'lazio',              'en'),
  ('lazio',            'לאציו',                'לאציו',              'he'),
  ('napoli',           'Napoli',               'napoli',             'en'),
  ('napoli',           'נאפולי',               'נאפולי',             'he'),
  ('bayern_munich',    'Bayern Munich',        'bayern munich',      'en'),
  ('bayern_munich',    'Bayern',               'bayern',             'en'),
  ('bayern_munich',    'באיירן מינכן',         'באיירן מינכן',       'he'),
  ('bayern_munich',    'באיירן',               'באיירן',             'he'),
  ('borussia_dortmund','Borussia Dortmund',    'borussia dortmund',  'en'),
  ('borussia_dortmund','Dortmund',             'dortmund',           'en'),
  ('borussia_dortmund','דורטמונד',             'דורטמונד',           'he'),
  ('psg',              'PSG',                  'psg',                'en'),
  ('psg',              'Paris Saint Germain',  'paris saint germain','en'),
  ('psg',              'פריז סן ז׳רמן',        'פריז סן זרמן',       'he'),
  ('ajax',             'Ajax',                 'ajax',               'en'),
  ('ajax',             'איאקס',                'איאקס',              'he'),
  ('benfica',          'Benfica',              'benfica',            'en'),
  ('benfica',          'בנפיקה',               'בנפיקה',             'he'),
  ('porto',            'Porto',                'porto',              'en'),
  ('porto',            'פורטו',                'פורטו',              'he'),
  ('galatasaray',      'Galatasaray',          'galatasaray',        'en'),
  ('galatasaray',      'גלאטסראיי',            'גלאטסראיי',          'he'),
  ('fenerbahce',       'Fenerbahce',           'fenerbahce',         'en'),
  ('olympiacos',       'Olympiacos',           'olympiacos',         'en'),
  ('olympiacos',       'אולימפיאקוס',          'אולימפיאקוס',        'he'),
  ('red_star',         'Red Star',             'red star',           'en'),
  ('red_star',         'הכוכב האדום',          'הכוכב האדום',        'he')
) as v(team_slug, alias, alias_norm, lang)
join teams t on t.slug = v.team_slug
on conflict (alias_normalized) do nothing;

-- Default settings
insert into app_settings (key, value) values
  ('removal_grace_runs',      '2'::jsonb),
  ('anomaly_drop_threshold',  '0.6'::jsonb),
  ('display_currency',        '"EUR"'::jsonb),
  ('timezone',                '"Asia/Jerusalem"'::jsonb)
on conflict (key) do nothing;
