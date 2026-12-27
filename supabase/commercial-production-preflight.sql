-- READ-ONLY commercial migration preflight.
-- Run with an authorized administrative read-only connection. Counts only.
-- This is not an entitlement or a migration. A successful query NEVER authorizes
-- assignment, release of customer access, or activation of production billing.
with inventory as (
  select 'records'::text as kind, owner_id, project_id from public.bd_operational_records
  union all select 'documents', owner_id, project_id from public.bd_croqui_documents
  union all select 'library', owner_id, project_id from public.bd_engineering_library
), candidates as (
  select i.kind, p.user_id as profile_id, p.active as owner_active,
         p.company_id as profile_company, pc.active as profile_company_active,
         po.company_count, po.company_id as portal_company, po.invalid_company_count
  from inventory i
  left join public.bd_profiles p on p.user_id=i.owner_id
  left join public.bd_companies pc on pc.id=p.company_id
  left join lateral (
    select count(distinct b.company_id) as company_count,
           (array_agg(distinct b.company_id) filter (where b.company_id is not null))[1] as company_id,
           count(*) filter (where b.company_id is null or c.active is distinct from true) as invalid_company_count
    from public.bd_portal_projects b
    left join public.bd_companies c on c.id=b.company_id
    where i.project_id is not null and b.operational_project_id=i.project_id
  ) po on true
), classified as (
  select kind, case
    when profile_id is null or owner_active is distinct from true then 'invalid_owner'
    when company_count>1 or
         (profile_company is not null and company_count=1 and profile_company is distinct from portal_company)
      then 'conflict'
    when (profile_company is not null and profile_company_active is distinct from true)
         or invalid_company_count>0 then 'invalid_company'
    when profile_company is null and company_count=0 then 'unlinked'
    else 'candidate_review_required'
  end as status
  from candidates
), counts as (
  select count(*) as legacy_rows,
         count(*) filter (where status='invalid_owner') as invalid_owner,
         count(*) filter (where status='conflict') as conflicts,
         count(*) filter (where status='invalid_company') as invalid_company,
         count(*) filter (where status='unlinked') as unlinked,
         count(*) filter (where status='candidate_review_required') as candidates
  from classified
)
select jsonb_build_object(
  'legacyRows',legacy_rows,
  'invalidOwner',invalid_owner,
  'conflicts',conflicts,
  'invalidCompany',invalid_company,
  'unlinked',unlinked,
  'candidateReviewRequired',candidates,
  'portalProjectsWithoutOperationalLink',
    (select count(*) from public.bd_portal_projects where operational_project_id is null),
  'activeCompanies',(select count(*) from public.bd_companies where active),
  'legacyReviewRequired', legacy_rows>0,
  'automaticAssignmentPermitted',false,
  'operationalAccessGranted',false,
  'productionReady',false
) as preflight
from counts;
