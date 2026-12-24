\set ON_ERROR_STOP on
begin;

do $$
declare
  client text;
begin
  foreach client in array array['anon', 'authenticated'] loop
    if has_table_privilege(client, 'public.research_chunks', 'select,insert,update,delete')
       or has_table_privilege(client, 'public.research_collections', 'select,insert,update,delete')
       or has_function_privilege(client, 'public.research_chunk_count(text)', 'execute')
       or has_function_privilege(client, 'public.hybrid_search(text,extensions.vector,jsonb,integer)', 'execute') then
      raise exception 'unexpected research access for %', client;
    end if;
  end loop;
end;
$$;

set local role service_role;
insert into public.research_collections (name, embedding_model, embedding_revision)
select name, 'BAAI/bge-small-en-v1.5', '5c38ec7c405ec4b44b94cc5a9bb96e735b38267a'
from (values ('papers'), ('other')) as collections(name);
insert into public.research_collections values ('stale', 'BAAI/bge-small-en-v1.5', 'old');

do $$
declare
  zeros real[] := array_fill(0::real, array[382]);
  query_vector extensions.vector := (array[1,0]::real[] || zeros)::extensions.vector;
  hits text[];
  scores real[];
  hit record;
begin
  if public.research_chunk_count('absent') <> 0 then raise exception 'missing collection count'; end if;
  insert into public.research_chunks (collection, content, metadata, embedding, sparse) values
    ('papers', 'nearest', '{}', query_vector, '{"8":1}'),
    ('papers', 'both', '{"page":2}', (array[1,1]::real[] || zeros)::extensions.vector, '{"7":1,"12":0.3,"123":0.3,"999":100}'),
    ('papers', 'keyword', '{}', (array[0,1]::real[] || zeros)::extensions.vector, '{"7":2}'),
    ('other', 'outside', '{}', query_vector, '{"7":99}');
  if public.research_chunk_count('papers') <> 3 then raise exception 'incorrect collection count'; end if;

  select array_agg(h.content order by ordinality), array_agg(h.score order by ordinality)
  into hits, scores from public.hybrid_search('papers', query_vector, '{}', 2) with ordinality h;
  if hits is distinct from array['nearest','both'] or scores is distinct from array[0,1]::real[] then
    raise exception 'dense ranks or limit incorrect: %, %', hits, scores;
  end if;

  -- Dense ranks 0/1/2, keyword ranks missing/1/0. Fuse before applying the final limit.
  select * into strict hit from public.hybrid_search('papers', query_vector, '{"7":1}', 1);
  if hit.content <> 'both' or hit.metadata <> '{"page":2}'::jsonb or hit.id is null
     or abs(hit.score + 3.0 / 61) > 0.000001 then
    raise exception 'incorrect hybrid winner or citation: %', hit;
  end if;
  select array_agg(h.content order by ordinality), array_agg(h.score order by ordinality)
  into hits, scores from public.hybrid_search('papers', query_vector, '{"7":1}') with ordinality h;
  if hits is distinct from array['both','keyword','nearest']
     or abs(scores[2] + 2.0 / 62 + 1.0 / 60) > 0.000001
     or abs(scores[3] + 2.0 / 60 + 1.0 / 1060) > 0.000001 then
    raise exception 'incorrect fusion, missing rank or collection scope: %, %', hits, scores;
  end if;

  -- The rare term wins narrowly: ln(4/1.5) > 2 * ln(4/2.5).
  select * into strict hit from public.hybrid_search('papers', query_vector, '{"7":1,"8":1}', 1);
  if hit.content <> 'nearest' or abs(hit.score + 3.0 / 60) > 0.000001 then
    raise exception 'incorrect collection-wide document frequencies';
  end if;

  select * into strict hit from public.hybrid_search('papers', query_vector, '{"9":1}', 1);
  if hit.content <> 'nearest' or abs(hit.score + 2.0 / 60 + 1.0 / 1060) > 0.000001 then
    raise exception 'unmatched keywords incorrectly used dense-only scoring';
  end if;

  -- Both rare terms together outweigh the common term. Ignore unrelated weights.
  select * into strict hit from public.hybrid_search('papers', query_vector, '{"7":1,"12":1,"123":1,"404":1}', 1);
  if hit.content <> 'both' or abs(hit.score + 2.0 / 61 + 1.0 / 60) > 0.000001 then
    raise exception 'incorrect multi-term keyword score: %', hit;
  end if;

  begin
    perform public.hybrid_search('stale', query_vector, '{}');
    raise exception 'stale embedding revision accepted';
  exception when raise_exception then
    if sqlerrm not like 'unknown research collection%' then raise; end if;
  end;
  begin
    insert into public.research_chunks (collection, content, embedding, sparse)
    values ('papers', 'invalid', query_vector, '{"7":0}');
    raise exception 'zero sparse weight accepted';
  exception when check_violation then null;
  end;
end;
$$;
rollback;
