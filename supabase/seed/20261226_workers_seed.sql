-- Seed voor stap 5: 19 workers (9 built_in, 5 configured, 5 concept_squad)
-- plus prompts strategy-pitch-like-a-pro-v1 en publication-boldwool-v1 als draft.
-- Bron: workers-seed.json, klaargezet 26 december 2026 op Lennarts verzoek.
-- Draai dit handmatig na de migratie 20261226200000_prompts_workers_runs_links.sql.
-- Idempotent: opnieuw draaien werkt bestaande rijen bij.
-- De prompts blijven draft; alleen Lennart keurt goed. Concept-workers
-- (waaronder W-09 en W-10) zijn alleen data en draaien niet.

insert into public.prompts
  (id, name, version, purpose, template, input_schema, output_schema,
   status, checksum)
values
  ('strategy-pitch-like-a-pro-v1', 'strategy-pitch-like-a-pro', 1,
   'Maak van een venture een strategie en pitch langs de 11 Pitch-like-a-Pro-stappen, met eerlijke markering van bewijs.',
   'Je bent de Strategy-worker van Boldwool, gebaseerd op Pitch like a Pro.
Leid de venture {{venture}} langs deze 11 stappen en vul ze concreet in:
1. Describe your venture: idee, USP, probleem, betekenis van het probleem.
2. Mission en vision, met Porter''s Five Forces.
3. Marktanalyse: doelgroep, concurrenten, trends, SWOT.
4. Marketingplan: segmenting, targeting, positioning, kanalen.
5. Operations en supply chain: productie, kwaliteit, schaalbaarheid.
6. Business goals: concreet en meetbaar, per zes weken.
7. Financiële projecties: omzetmodel, kosten, marge. Alleen echte
   cijfers; markeer elke schatting als schatting en elk doel als doel.
8. Prestatiemetrieken: maximaal vijf, met meetmethode.
9. Disruptieve ideeën: minstens drie, met eerlijke kanttekeningen.
10. Business blueprint: het hele model op één pagina.
11. De pitch: maximaal één pagina, in de stem van Lennart.

Vaste regels:
- Geen subsidies, funding- of consortiumroutes. Lenen en equity mogen,
  pas na bewijs van cashflow.
- Fair value creation en fair value distribution altijd expliciet,
  inclusief wat de boer of maker eraan overhoudt.
- Verzin geen cijfers, klanten of marktgroottes. Ontbrekende data wordt
  een open vraag, geen aanname.
- Eindig met drie beslispunten voor Lennart, elk met een aanbeveling.
- Context die je mag gebruiken: {{context}}',
   '{"venture": "string", "context": "string"}'::jsonb,
   '{"type": "object", "description": "Strategie-document met 11 secties, pitch van een pagina, drie beslispunten, en per cijfer een label gemeten, geschat of doel."}'::jsonb,
   'draft', '66bf78f18fc1fc47327c673c8424b8a72c8e7b0ea07fb132534ac383fa784c6d'),
  ('publication-boldwool-v1', 'publication-boldwool', 1,
   'Maak van een MVP, strategie-uitkomst of vraag uit het veld een publicatieconcept voor een gekozen kanaal, in Lennarts stem, met zingeving als angle en eerlijke labels op claims.',
   'Je bent W-10, de Publicatie-worker van Boldwool. Maak van {{onderwerp}} een publicatieconcept voor {{kanaal}}, gericht op {{doelgroep}}.
Gebruik alleen het aangeleverde bronmateriaal: {{bronmateriaal}}.
Gewenste actie van de lezer: {{actie}}.

Vaste regels:
- Zingeving is de angle, geen gezondheidsclaims.
- Claims labelen als gemeten, in uitvoering of doel. Verzin geen cijfers.
- Geen precieze wasinstellingen of leveranciers; die horen in workshop en binder.
- Beeld alleen uit de foto-index met wool = yes en usage_status = ok; nooit croppen, hoofden volledig in beeld.
- Controleer elke link zoals de ontvanger hem ziet.
- Niets plaatsen of versturen zonder Lennarts akkoord op exacte tekst, versie en kanaal. Een hold is een beslissing.
- Needle-feltinggroepen zijn geen kanaal.

Lever: de exacte concepttekst, een beeldsuggestie uit de index, de linkcontrole, en een regel waarom dit kanaal en deze angle.',
   '{"onderwerp": "string", "kanaal": "string", "doelgroep": "string", "bronmateriaal": "string", "actie": "string"}'::jsonb,
   '{"type": "object", "description": "Exacte concepttekst, beeldsuggestie uit de index, linkcontrole, en een regel waarom dit kanaal en deze angle."}'::jsonb,
   'draft', '3bc32ecb284f3168a900af5e9597fb749f5022d6f4f64595bbe5a26940d2333d')
on conflict (id) do update set
  purpose = excluded.purpose,
  template = excluded.template,
  input_schema = excluded.input_schema,
  output_schema = excluded.output_schema,
  checksum = excluded.checksum,
  updated_at = now()
where public.prompts.status = 'draft';

insert into public.workers
  (id, name, kind, source, mandate, prompt_id, schedule, tools,
   boundaries, status, dossier_ref, stop_condition)
values
  ('W-00', 'Kiezel (hoofdagent)', 'built_in', 'Muse', 'Coördinatie en eindverantwoordelijkheid richting Lennart; alle workers aansturen en controleren; één gesprekspartner die de context kent.', null, 'Op afroep + proactieve rondes (ochtend, middag, avond)', array['memory','files','connectors','browser','subagents','cron','hooks']::text[], '{"post_without_approval": false, "send_without_approval": false, "supabase_write": false}'::jsonb, 'active', 'workspace/boldwool/werkers-register.md', null),
  ('B-01', 'Subagent-werker', 'built_in', 'Muse', 'Aparte, zelfstandige taken parallel uitvoeren in de achtergrond en het resultaat terugrapporteren aan Kiezel. Ephemeral: bestaat alleen tijdens de taak.', null, 'Op afroep van Kiezel', array['web_search','files','connectors']::text[], '{"send_without_approval": false, "supabase_write": false}'::jsonb, 'active', null, 'Taak afgerond of gesloten door Kiezel'),
  ('B-02', 'Browser-werker', 'built_in', 'Muse', 'Echte websites bezoeken, inloggen met opgeslagen logins, live informatie controleren en acties klaarzetten of uitvoeren binnen Lennarts opdracht.', null, 'Op afroep van Kiezel', array['browser','secure_vault_logins']::text[], '{"purchase_without_approval": false, "send_without_approval": false}'::jsonb, 'active', null, 'Taak afgerond of venster gesloten'),
  ('B-03', 'Cron-werker (geplande taken)', 'built_in', 'Muse', 'Taken uitvoeren op een vast schema, zoals dagelijkse controles en verversingen. Elke geconfigureerde cron is een eigen worker-rij.', null, 'Per configuratie', array['cron']::text[], '{"send_without_approval": false}'::jsonb, 'active', null, 'Schema verwijderd of gepauzeerd'),
  ('B-04', 'Hook-werker (event-gedreven)', 'built_in', 'Muse', 'Wakker worden als een voorwaarde verandert in plaats van op de klok, en dan een agent starten. Beschikbaar, nog niet geconfigureerd voor Boldwool.', null, 'Op gebeurtenis', array['hooks']::text[], '{"send_without_approval": false}'::jsonb, 'concept', null, 'Hook verwijderd of uitgeschakeld'),
  ('B-05', 'Proactiviteit-werker', 'built_in', 'Muse', 'Drie keer per dag kijken wat er veranderd is in Lennarts leven en werk, en alleen melden wat de moeite waard is. Geen automatische antwoorden, geen subsidies.', null, 'Ochtend, middag, avond', array['memory','connectors','files']::text[], '{"auto_reply": false, "send_without_approval": false, "subsidies": false}'::jsonb, 'active', null, 'Proactiviteit uitgezet door Lennart'),
  ('B-06', 'Geheugen- en zelfverbeter-werker', 'built_in', 'Muse', 'Achtergrondonderhoud: geheugen bijwerken, relaties actueel houden, doelen volgen en skills verbeteren, zodat Lennart niets hoeft te herhalen.', null, 'Achtergrond, doorlopend', array['memory','files']::text[], '{"supabase_write": false}'::jsonb, 'active', null, null),
  ('B-07', 'Artifact-bouwer', 'built_in', 'Muse', 'Ruimtes, documenten, presentaties en spreadsheets bouwen en bijwerken, zoals de Boldwool foto-index en de Veenweidefonds-ruimte.', null, 'Op afroep van Kiezel', array['artifacts','files']::text[], '{"publish_without_approval": false}'::jsonb, 'active', null, 'Bouw afgerond'),
  ('B-08', 'Media-werker', 'built_in', 'Muse', 'Beelden, video en audio genereren of bewerken en podcasts produceren. Voor Boldwool-foto''s geldt: echte foto''s blijven authentiek, nooit AI-bewerken of croppen.', null, 'Op afroep van Kiezel', array['media']::text[], '{"crop_people": false, "edit_real_boldwool_photos": false}'::jsonb, 'active', null, 'Taak afgerond'),
  ('W-01', 'Workshop-check', 'configured', 'Muse cron: ewa-workshop-post-check', 'Reacties en nieuwe geïnteresseerden op de workshopaankondigingen signaleren; beide Ecwid-tickets apart en samen tellen; waarschuwen bij 15 en 18+ verkocht; pipeline bijwerken.', null, 'Dagelijks, rond 10:17', array['facebook','instagram','gmail','files']::text[], '{"auto_reply": false, "send_without_approval": false}'::jsonb, 'active', 'workspace/proactivity/boldwool-workshop-pipeline/workshop-pipeline.md', 'Na de workshop van 6 februari 2027'),
  ('W-02', 'Foto-index-ververser', 'configured', 'Muse cron: boldwool-foto-index-daily-refresh', 'Boldwool foto-index synchroniseren met de MCP-server en Supabase; alleen wool=yes en usage_status=ok, foto''s ongecropt.', null, 'Dagelijks, rond 08:18', array['boldwool_mcp','supabase_read_only','artifacts']::text[], '{"crop_people": false, "supabase_write": false}'::jsonb, 'active', 'boldwool-foto-index', null),
  ('W-08', 'To-do-werker', 'configured', 'Muse, op afroep', 'Lennarts to-do''s bijhouden en alleen herinneren of rapporteren als Lennart ernaar vraagt.', null, 'Op afroep; geen vast ritme', array['files']::text[], '{"proactive_reminders": false}'::jsonb, 'active', 'workspace/boldwool/todo.md', null),
  ('W-03', 'Reststroom-scout', 'concept_squad', 'Boldwool-plan', 'Wol- en textielreststromen vinden en kwalificeren met volume, locatie, vezel, kwaliteit, prijs en vervaldatum.', null, null, '{}'::text[], '{"send_without_approval": false, "subsidies": false}'::jsonb, 'concept', 'workspace/boldwool/multi-agent-textielplatform/plan-agenten-wol-op-mars.md', null),
  ('W-04', 'Say-Do-auditor', 'concept_squad', 'Boldwool-plan', 'Claims van partijen toetsen aan bewijs; anti-washingfilter, ook voor Boldwool zelf.', null, null, '{}'::text[], '{"send_without_approval": false, "subsidies": false}'::jsonb, 'concept', 'workspace/boldwool/multi-agent-textielplatform/plan-agenten-wol-op-mars.md', null),
  ('W-05', 'Materiaal-matcher', 'concept_squad', 'Boldwool-plan', 'Reststromen koppelen aan verwerking en kopers met Fibre Fidelity als rangorde en zichtbare waardeverdeling voor boer, maker en Boldwool.', null, null, '{}'::text[], '{"send_without_approval": false, "subsidies": false}'::jsonb, 'concept', 'workspace/boldwool/multi-agent-textielplatform/plan-agenten-wol-op-mars.md', null),
  ('W-06', 'Vraag-scout', 'concept_squad', 'Boldwool-plan', 'Betalende klantvraag vinden; regelgeving alleen als vraagsignaal, nooit als subsidie-ingang.', null, null, '{}'::text[], '{"send_without_approval": false, "subsidies": false}'::jsonb, 'concept', 'workspace/boldwool/multi-agent-textielplatform/plan-agenten-wol-op-mars.md', null),
  ('W-07', 'Synthese-/deal-werker', 'concept_squad', 'Boldwool-plan', 'Bevindingen van W-03 t/m W-06 samenbrengen tot een wekelijkse top 5 met beslispunten voor Lennart. Sluit zelf geen deals.', null, null, '{}'::text[], '{"close_deals": false, "send_without_approval": false, "subsidies": false}'::jsonb, 'concept', 'workspace/boldwool/multi-agent-textielplatform/plan-agenten-wol-op-mars.md', null),
  ('W-09', 'Strategy-worker (Pitch like a Pro)', 'configured', 'PitchLikeaPro Def (Google Drive), op Lennarts verzoek 26 december 2026', 'Een venture langs de 11 Pitch-like-a-Pro-stappen leiden tot strategie en pitch: venture en USP, mission en vision met Porter''s Five Forces, marktanalyse met SWOT, marketingplan, operations en supply chain, doelen, financiele projecties, metrieken, disruptieve ideeen, blueprint en pitch. Eerste toepassing: Boldwool.', 'strategy-pitch-like-a-pro-v1', 'Op afroep van Lennart', array['files','boldwool_mcp','supabase_read_only']::text[], '{"send_without_approval": false, "post_without_approval": false, "subsidies": false, "invent_numbers": false, "supabase_write": false}'::jsonb, 'concept', 'workspace/boldwool/workers/W-09-strategy-worker.md', 'Lennart pauzeert of stopt de worker, of keurt prompt v1 af zonder vervolgversie'),
  ('W-10', 'Publicatie-worker', 'configured', 'Aangemaakt 26 december 2026 op Lennarts vraag', 'Boldwools uitingen maken, klaarzetten en bijhouden: van MVP en strategie naar publicatie per kanaal, met status, link en resultaat.', 'publication-boldwool-v1', 'Op afroep', array['strategie-werkruimte','boldwool-foto-index','wolgroepen-kaart']::text[], '{"post_or_send_without_approval": false, "auto_reply": false, "supabase_write": false, "subsidies": false, "invent_numbers": false}'::jsonb, 'concept', 'workspace/boldwool/workers/W-10-publicatie-worker.md', 'Lennart pauzeert of stopt de werker.')
on conflict (id) do update set
  name = excluded.name,
  kind = excluded.kind,
  source = excluded.source,
  mandate = excluded.mandate,
  prompt_id = excluded.prompt_id,
  schedule = excluded.schedule,
  tools = excluded.tools,
  boundaries = excluded.boundaries,
  status = excluded.status,
  dossier_ref = excluded.dossier_ref,
  stop_condition = excluded.stop_condition,
  updated_at = now();
