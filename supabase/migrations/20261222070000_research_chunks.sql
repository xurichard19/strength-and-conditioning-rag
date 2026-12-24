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
grant select, insert on public.research_collections to service_role;
grant select, insert, update on public.research_chunks to service_role;

-- Reuse the same collection size for indexing checks and BM25 document frequency.
create function public.research_chunk_count(p_collection text)
returns bigint language sql stable security invoker set search_path = pg_catalog as $$
  select count(*) from public.research_chunks c where c.collection = p_collection;
$$;
revoke all on function public.research_chunk_count(text) from public, anon, authenticated;
grant execute on function public.research_chunk_count(text) to service_role;

-- Supply the normalized BGE query and the same BM25 feature ID -> weight map
-- used for the passages. An empty map means the query had no keyword tokens.
create function public.hybrid_search(
  p_collection text,
  p_embedding extensions.vector,
  p_sparse jsonb,
  p_limit integer default 10
) returns table (id uuid, content text, metadata jsonb, score real)
language plpgsql stable security invoker set search_path = pg_catalog as $$
declare
  candidate_limit integer := p_limit;
  chunk_count double precision;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'research result limit must be between 1 and 1000';
  end if;
  if p_embedding is null or extensions.vector_dims(p_embedding) <> 384
      or extensions.vector_norm(p_embedding) = 0 then
    raise exception 'expected a nonzero 384-dimensional research query';
  end if;
  if jsonb_typeof(p_sparse) is distinct from 'object'
      or p_sparse @? 'strict $.* ? (@.type() != "number" || @ <= 0)' then
    raise exception 'expected a map of positive BM25 weights';
  end if;
  if not exists (select 1 from public.research_collections rc
      where rc.name = p_collection and rc.embedding_model = 'BAAI/bge-small-en-v1.5'
        and rc.embedding_revision = '5c38ec7c405ec4b44b94cc5a9bb96e735b38267a') then
    raise exception 'unknown research collection or incompatible embedding model or revision';
  end if;

  if p_sparse <> '{}'::jsonb then
    candidate_limit := greatest(75, p_limit);
    chunk_count := public.research_chunk_count(p_collection);
  end if;

  return query
  with nearest as (
    -- Exact cosine ordering avoids dropping neighbors in a filtered HNSW scan.
    select c.id, extensions.cosine_distance(c.embedding, p_embedding) as distance
    from public.research_chunks c
    where c.collection = p_collection
    order by distance, c.id
    limit candidate_limit
  ), dense as (
    select n.id, row_number() over (order by n.distance, n.id) - 1 as pos from nearest n
  ), term_hits as (
    -- Both vectors already contain length-adjusted term weights. Compute each
    -- feature's document frequency over the entire collection before limiting.
    select c.id, t.key, (c.sparse ->> t.key)::real as doc_weight, t.value::real as query_weight,
      count(*) over (partition by t.key) as df
    from jsonb_each_text(p_sparse) t
    join public.research_chunks c on c.collection = p_collection and c.sparse ? t.key
  ), bm25 as (
    select h.id, sum(h.doc_weight * (h.query_weight * ln((chunk_count + 1) / (h.df + 0.5))::real)
      order by length(h.key), h.key collate "C") as relevance
    from term_hits h
    group by h.id
    order by relevance desc, h.id
    limit candidate_limit
  ), keyword as (
    select b.id, row_number() over (order by b.relevance desc, b.id) - 1 as pos from bm25 b
  ), ranked as (
    -- Chroma uses zero-based ranks and single-precision scores, lowest first.
    -- A tokenized query with no matches still receives the missing rank of 1000.
    select coalesce(d.id, k.id) as chunk_id,
      case when p_sparse = '{}'::jsonb then d.pos::real
        else -(2::real / (60 + coalesce(d.pos, 1000))::real
             + 1::real / (60 + coalesce(k.pos, 1000))::real)
      end as fused
    from dense d full join keyword k on k.id = d.id
    order by fused, chunk_id
    limit p_limit
  )
  select c.id, c.content, c.metadata, r.fused
  from ranked r join public.research_chunks c on c.collection = p_collection and c.id = r.chunk_id
  order by r.fused, r.chunk_id;
end;
$$;

revoke all on function public.hybrid_search(text, extensions.vector, jsonb, integer)
  from public, anon, authenticated;
grant execute on function public.hybrid_search(text, extensions.vector, jsonb, integer) to service_role;

notify pgrst, 'reload schema';
