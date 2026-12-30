\set ON_ERROR_STOP on
\set A '11111111-1111-1111-1111-111111111111'
\set B '22222222-2222-2222-2222-222222222222'
insert into auth.users values (:'A','a@x.test'), (:'B','b@x.test');

create function public.must_fail(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'SECURITY: statement succeeded but must fail: %', q;
end $$;
create function public.must_equal(q text, want bigint) returns void language plpgsql as $$
declare got bigint;
begin execute q into got; if got is distinct from want then raise exception 'expected % got %: %', want, got, q; end if; end $$;
grant execute on function public.must_fail(text), public.must_equal(text,bigint) to authenticated, anon, service_role;

set role service_role;
select reserve_upload(:'A', 'aaaaaaaa-0000-0000-0000-000000000001', null, 'a.txt', 10, 'text/plain', 100);
select must_fail($$select reserve_upload('11111111-1111-1111-1111-111111111111', gen_random_uuid(), null, 'big', 95, 'x', 100)$$);
select must_fail($$select reserve_upload('11111111-1111-1111-1111-111111111111', gen_random_uuid(), null, 'huge', 524288001, 'x', 9999999999)$$);
insert into folders(id,user_id,name) values ('f0000000-0000-0000-0000-000000000001', :'A', 'root');
insert into folders(id,user_id,name,parent_id) values ('f0000000-0000-0000-0000-000000000002', :'A', 'child','f0000000-0000-0000-0000-000000000001');
select must_fail($$update folders set parent_id='f0000000-0000-0000-0000-000000000002' where id='f0000000-0000-0000-0000-000000000001'$$);
select must_fail($$insert into folders(user_id,name,parent_id) values ('22222222-2222-2222-2222-222222222222','x','f0000000-0000-0000-0000-000000000001')$$);
update cloud_files set folder_id='f0000000-0000-0000-0000-000000000002';
select set_folder_trash(:'A','f0000000-0000-0000-0000-000000000001', false);
select must_equal('select count(*) from cloud_files where deleted_at is not null', 1);
select set_folder_trash(:'A','f0000000-0000-0000-0000-000000000001', true);
select must_equal('select count(*) from cloud_files where deleted_at is not null', 0);
select must_equal($$select hit_rate_limit('k',2,60)::int + hit_rate_limit('k',2,60)::int + hit_rate_limit('k',2,60)::int$$, 2);
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
select id as pid from save_project(null, 'mine', 0, '[{"path":"index.html","content":"<h1>"}]') \gset
select save_project(:'pid', 'mine2', 1, '[{"path":"a.js","content":"1"}]');
select must_fail(format($$select save_project(%L,'stale',1,'[]')$$, :'pid'));
insert into conversations(id,title) values ('c0000000-0000-0000-0000-000000000001','secret');
select record_heartbeat('editor', current_date);
select record_heartbeat('editor', current_date);
select must_equal('select sum(seconds) from usage_daily', 30);
select must_fail($$insert into cloud_files(user_id,name,size,r2_key) values (auth.uid(),'x',1,auth.uid()||'/x')$$);
select must_fail($$update cloud_files set size=1$$);
select must_fail($$update usage_daily set seconds=999999$$);
select must_fail($$select * from oauth_tokens$$);
select must_fail($$select hit_rate_limit('z',1,1)$$);
select must_fail($$select reserve_upload(auth.uid(), gen_random_uuid(), null,'x',1,'x',100)$$);
select must_fail($$select set_folder_trash(auth.uid(),'f0000000-0000-0000-0000-000000000001',false)$$);

select set_config('request.jwt.claim.sub', :'B', false);
select must_equal('select count(*) from projects', 0);
select must_equal('select count(*) from project_files', 0);
select must_equal('select count(*) from conversations', 0);
select must_equal('select count(*) from cloud_files', 0);
select must_equal('select count(*) from folders', 0);
select must_equal('select count(*) from profiles', 1);
select must_fail($$insert into messages(conversation_id,role,content) values ('c0000000-0000-0000-0000-000000000001','user','intrude')$$);
select must_fail(format($$insert into project_files(project_id,path) values (%L,'evil')$$, :'pid'));
select must_fail($$insert into projects(user_id,name) values ('11111111-1111-1111-1111-111111111111','spoof')$$);
reset role;

set role anon;
select must_fail('select * from projects');
select must_fail('select * from profiles');
reset role;
\echo ALL DATABASE TESTS PASSED
