-- BLAST DESIGN | Ajuste de segurança do armazenamento do Portal do Cliente
-- Execute uma vez no SQL Editor depois da estrutura inicial.
drop policy if exists bd_storage_client_read on storage.objects;
create policy bd_storage_client_read
on storage.objects for select to authenticated
using (
  bucket_id = 'bd-client-files'
  and exists (
    select 1
    from public.bd_project_files f
    join public.bd_portal_projects pr on pr.id = f.project_id
    join public.bd_project_access a on a.project_id = f.project_id
    join public.bd_profiles p on p.user_id = a.user_id
    where f.storage_path = storage.objects.name
      and f.project_id = ((storage.foldername(storage.objects.name))[1])::uuid
      and f.downloadable = true
      and pr.allow_downloads = true
      and pr.published = true
      and a.user_id = auth.uid()
      and a.can_view = true
      and a.can_download = true
      and p.active = true
      and p.role = 'client'
      and p.company_id = pr.company_id
  )
);
