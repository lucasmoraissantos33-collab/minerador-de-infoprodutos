ALTER TABLE `offers` ADD COLUMN `cover_image_url` text;
--> statement-breakpoint
ALTER TABLE `offers` ADD COLUMN `cover_type` text DEFAULT 'sem_print' NOT NULL;
--> statement-breakpoint
ALTER TABLE `offers` ADD COLUMN `cover_source_url` text;
--> statement-breakpoint
ALTER TABLE `offers` ADD COLUMN `cover_note` text DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE `offers` SET `cover_type` = 'print_pagina', `cover_source_url` = `landing_url`, `cover_note` = 'Print real do topo da página pública da oferta, capturado e conferido em 06/12/2026.' WHERE `landing_url` LIKE '%sl.iasemlimites.com%' OR `landing_url` LIKE '%neuropsicologia-esquematizada.vercel.app%' OR `landing_url` LIKE '%abcdaeducacaomais.com.br%' OR `landing_url` LIKE '%eduelle.com%' OR `landing_url` LIKE '%despertarmagnata.ai.studio%' OR `landing_url` LIKE '%kit-cidade-papelao.vercel.app%' OR `landing_url` LIKE '%cristaorico.com.br%' OR `landing_url` LIKE '%quiz-mulher-bifurcacao.vercel.app%' OR `landing_url` LIKE '%betterme-pilates-exercises.com%' OR `landing_url` LIKE '%dietadas3fasesmeufluxo.com%' OR `landing_url` LIKE '%quiz-calistenia-militar-homem.vercel.app%' OR `landing_url` LIKE '%plan.yoga-go.io%';
--> statement-breakpoint
UPDATE `offers` SET `cover_note` = 'Sem print verificado: a captura da VSL saiu praticamente preta, inutilizável como prova visual. Pendente de moderação até uma captura pública legível ou print do anunciante ser conferido.' WHERE `cover_type` = 'sem_print' AND `landing_url` LIKE '%efeitodanielowski07.com.br%';
--> statement-breakpoint
UPDATE `offers` SET `cover_note` = 'Sem print verificado: o destino da oferta é WhatsApp, sem página pública para capturar. Pendente de moderação até um print público do anunciante ser conferido.' WHERE `cover_type` = 'sem_print' AND `format` = 'whatsapp';
--> statement-breakpoint
UPDATE `offers` SET `cover_note` = 'Sem print verificado: nenhuma landing pública foi localizada a partir do anúncio. Pendente de moderação até a página ou o perfil público do anunciante ser conferido.' WHERE `cover_type` = 'sem_print' AND `landing_url` IS NULL AND `cover_note` = '';
