-- Tarife kategorileri: profil bazında yönetilebilir (yeni kategori aç, eskisini kapat).
-- Kategori adı tariffs.category metni olarak kalır; bu tablo sıra ve aktif/pasif bilgisini tutar.
create table if not exists public.tariff_categories (
  id bigint generated always as identity primary key,
  clinic_id bigint not null,
  profile_id bigint not null references public.tariff_profiles(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (profile_id, name)
);

alter table public.tariff_categories enable row level security;

create policy tariff_categories_select on public.tariff_categories for select to authenticated using (clinic_id = get_my_clinic_id());
create policy tariff_categories_insert on public.tariff_categories for insert to authenticated with check (clinic_id = get_my_clinic_id());
create policy tariff_categories_update on public.tariff_categories for update to authenticated using (clinic_id = get_my_clinic_id()) with check (clinic_id = get_my_clinic_id());
create policy tariff_categories_delete on public.tariff_categories for delete to authenticated using (clinic_id = get_my_clinic_id());

revoke all on public.tariff_categories from anon;

-- Mevcut kategorileri her profil için tohumla (eski sabit branş sırasına göre)
insert into public.tariff_categories (clinic_id, profile_id, name, sort_order)
select t.clinic_id, t.profile_id, t.category,
  case
    when lower(t.category) like '%cerrahi%' then 1
    when lower(t.category) like '%endodont%' then 2
    when lower(t.category) like '%konservatif%' or lower(t.category) like '%restoratif%' then 3
    when lower(t.category) like '%periodont%' then 4
    when lower(t.category) like '%protez%' then 5
    when lower(t.category) like '%ortodont%' then 6
    when lower(t.category) like '%pedodont%' then 7
    when lower(t.category) like '%muayene%' or lower(t.category) like '%teşhis%' then 8
    else 9
  end
from (select distinct clinic_id, profile_id, category from public.tariffs where profile_id is not null and category is not null and category <> '') t
on conflict (profile_id, name) do nothing;
