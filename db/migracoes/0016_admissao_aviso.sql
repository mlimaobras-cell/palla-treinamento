ALTER TABLE "admissoes" ADD COLUMN "aviso_privacidade_versao" text;--> statement-breakpoint
ALTER TABLE "admissoes" ADD COLUMN "aviso_aceito_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "admissao_links" ADD COLUMN "token_cifrado" text;