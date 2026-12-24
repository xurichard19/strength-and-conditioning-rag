create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- Chroma stores the embedding model and revision once per collection.
create table public.research_collections (
  name text primary key check (name ~ '[^[:space:]]'),
  embedding_model text not null check (embedding_model ~ '[^[:space:]]'),
  embedding_revision text not null check (embedding_revision ~ '[^[:space:]]')
);

create table public.research_chunks (
  collection text not null references public.research_collections(name) on delete cascade,
  id uuid not null default gen_random_uuid(),
  content text not null check (content ~ '[^[:space:]]'),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  -- BGE-small-en-v1.5 produces 384 dimensions. Cosine search excludes zero vectors.
  embedding extensions.vector(384) not null check (extensions.vector_norm(embedding) > 0),
  -- BM25 feature IDs map to positive term weights. Tokenless passages use {}.
  sparse jsonb not null check (
    jsonb_typeof(sparse) = 'object'
    and not (sparse @? 'strict $.* ? (@.type() != "number" || @ <= 0)')
  ),
  primary key (collection, id)
);

-- Keep one source of truth for citations. Local files may lack a document ID.
create index research_chunks_document_id_idx on public.research_chunks (collection, (metadata ->> 'document_id'));
create index research_chunks_embedding_idx on public.research_chunks
  using hnsw (embedding extensions.vector_cosine_ops);
-- GIN supports term membership lookups without substituting ts_rank for BM25.
create index research_chunks_sparse_idx on public.research_chunks using gin (sparse);

-- The shared research corpus is accessed only by backend services.
alter table public.research_collections enable row level security;
alter table public.research_chunks enable row level security;
revoke all on public.research_collections, public.research_chunks from public, anon, authenticated, service_role;
grant usage on schema extensions to service_role;
grant select, insert, update, delete on public.research_collections, public.research_chunks to service_role;

notify pgrst, 'reload schema';
