alter table public.tenant add column logo_url text, add column pix_key text,
 add column pix_receiver_name text check (char_length(pix_receiver_name)<=25),
 add column pix_city text check (char_length(pix_city)<=15);
grant update (logo_url,pix_key,pix_receiver_name,pix_city) on public.tenant to authenticated;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
 values ('store-assets','store-assets',true,2097152,array['image/png','image/jpeg','image/webp'])
 on conflict (id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy store_assets_read on storage.objects for select to public using (bucket_id='store-assets');
create policy store_assets_insert on storage.objects for insert to authenticated with check
 (bucket_id='store-assets' and (storage.foldername(name))[1]=public.get_current_tenant_id()::text and public.is_gerente_ou_desenvolvedor());
create policy store_assets_update on storage.objects for update to authenticated using
 (bucket_id='store-assets' and (storage.foldername(name))[1]=public.get_current_tenant_id()::text and public.is_gerente_ou_desenvolvedor())
 with check (bucket_id='store-assets' and (storage.foldername(name))[1]=public.get_current_tenant_id()::text and public.is_gerente_ou_desenvolvedor());
create policy store_assets_delete on storage.objects for delete to authenticated using
 (bucket_id='store-assets' and (storage.foldername(name))[1]=public.get_current_tenant_id()::text and public.is_gerente_ou_desenvolvedor());

