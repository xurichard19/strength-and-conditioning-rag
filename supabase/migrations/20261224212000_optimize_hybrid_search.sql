select extensions.vector_dims('[1]'::extensions.vector);
create or replace function public.hybrid_search(
  p_collection text,
  p_embedding extensions.vector,
  p_sparse jsonb,
  p_limit integer default 10
) returns table (id uuid, content text, metadata jsonb, score real)
language plpgsql stable security invoker set search_path = pg_catalog
set hnsw.ef_search = 100 as $$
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
  with candidates as materialized (
    select c.id, c.embedding operator(extensions.<=>) p_embedding as distance
    from public.research_chunks c
    where c.collection = p_collection and candidate_limit <= 100
    order by distance
    limit candidate_limit
  ), nearest as (
    -- Use exact search for larger limits or when collection filtering leaves too few candidates.
    select * from candidates where (select count(*) from candidates) = candidate_limit
    union all
    (select c.id, extensions.cosine_distance(c.embedding, p_embedding) as distance
     from public.research_chunks c
     where c.collection = p_collection and (select count(*) from candidates) < candidate_limit
     order by distance, c.id
     limit candidate_limit)
  ), dense as (
    select n.id, row_number() over (order by n.distance, n.id) - 1 as pos from nearest n
  ), terms as materialized (
    -- Preserve the original floating-point sum order with a compact term number.
    select key, value::real as query_weight,
      row_number() over (order by length(key), key collate "C")::integer as ord
    from jsonb_each_text(p_sparse)
  ), matching as (
    -- The two OFFSET 0 clauses unpack each chunk once and keep JSONB out of the sort.
    select c.id, c.sparse || '{}'::jsonb as weights
    from public.research_chunks c
    where c.collection = p_collection and p_sparse <> '{}'::jsonb
      and c.sparse ?| array(select key from terms)
    offset 0
  ), term_hits as (
    select m.id, h.*, count(*) over (partition by h.ord) as df
    from matching m
    join lateral (
      select t.ord, t.query_weight, (m.weights ->> t.key)::real as doc_weight
      from terms t offset 0
    ) h on h.doc_weight is not null
  ), bm25 as (
    select h.id, sum(h.doc_weight * (h.query_weight * ln((chunk_count + 1) / (h.df + 0.5))::real)
      order by h.ord) as relevance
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
