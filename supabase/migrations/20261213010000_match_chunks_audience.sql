drop function match_chunks(extensions.vector, int);
create function match_chunks(query_embedding extensions.vector(1024), match_count int default 6, audiences text[] default '{all}')
returns table (id uuid, content text, metadata jsonb, similarity float)
language sql stable security invoker set search_path = public, extensions as $$
  select id, content, metadata, 1 - (embedding <=> query_embedding) from source_chunks
  where audience = any (audiences)
  order by embedding <=> query_embedding limit match_count $$;
