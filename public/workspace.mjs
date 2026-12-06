import { buildGraph } from './model.mjs';
const $ = id => document.getElementById(id);
let selected, workspace, epoch = 0;
const inviteToken = new URLSearchParams(location.hash.slice(1)).get('invite');
$('accept').hidden = !inviteToken;
function element(tag, value) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  return node;
}
function status(message) { $('status').textContent = message; }
async function request(path, method = 'GET', body) {
  const response = await fetch('/api/service?hopnPath=' + encodeURIComponent(path), { method, ...(body ? {
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'The workspace service is unavailable.'), { status: response.status });
  return data;
}
const endpoint = path => 'org/' + encodeURIComponent($('org').value) + '/' + path;
function table(container, headers, rows) {
  const wrap = element('div'); wrap.className = 'scroll table-box';
  const grid = element('table'), head = grid.createTHead().insertRow(), body = grid.createTBody();
  for (const header of headers) head.append(element('th',header));
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) {
      const cell = row.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = String(value ?? '—');
    }
  }
  wrap.append(grid);
  container.replaceChildren(rows.length ? wrap : element('p','No records to show.'));
}
const button = (label, action) => {
  const node = element('button',label);
  node.type = 'button'; node.addEventListener('click',action);
  return node;
};
function evidence(container, edges) {
  table(container, ['From','Relation','To','Record','Source','Observed UTC','Trust'],
    edges.map(e => [e.from,e.type,e.to,e.recordId,e.source,e.timestamp,e.trust]));
}
function impact(container, result) {
  if (result.error) { container.append(element('p',result.error)); return; }
  for (const key of ['organizations','products','lots','customers']) {
    const values = result[key].map(item => typeof item === 'string' ? item : item.name || item.id);
    container.append(element('p',key[0].toUpperCase()+key.slice(1)+' ('+values.length+') · '+(values.join(', ') || 'None')));
  }
  const detail = element('details');
  detail.append(element('summary','Graph evidence ('+result.evidence.length+')'));
  const holder = element('div'); evidence(holder,result.evidence); detail.append(holder); container.append(detail);
}
function quality() {
  if (!workspace) return;
  const filter = $('filter').value;
  const editable = !$('editor').hidden;
  table($('quality-view'), ['Record','Type','Route','Trust','Reasons','Review','Source / observed','Edit'],
    workspace.audit.filter(row => filter === 'All' || row.route === filter).map(item => {
      const { record, route, score, reasons, key, decision } = item;
      return [record.id,record.kind,route,score,reasons.join(', '),decision ? decision.state+' · '+decision.note : '—',
        (record.source ?? '—')+' · '+(record.observedAt ?? '—'),editable ? button('Select',() => {
          selected = key;
          $('edit').elements.record.value = JSON.stringify(record,null,2);
          $('review').hidden = route !== 'Quarantine';
          $('editor').scrollIntoView();
        }) : '—'];
    }));
}
function adminView(data) {
  const form = $('settings');
  for (const [key,value] of Object.entries({ name:data.name, ...data.thresholds })) form.elements[key].value = value;
  table($('members'), ['Email','Role','Action'], data.members.map(member => {
    const picker = element('select');
    picker.setAttribute('aria-label','Role for '+member.email);
    for (const role of ['Admin','Analyst','Viewer','Remove']) picker.add(new Option(role,role));
    picker.value = member.role;
    return [member.email,picker,button('Save',() => run(async () => {
      await request(endpoint('members/'+member.id),'PATCH',{role:picker.value});
      await signIn(await request('session'));
    }))];
  }));
  table($('audit-log'), ['UTC','Actor','Action','Target','Details'],
    data.audit.map(entry => [entry.at,entry.actor,entry.action,entry.target,JSON.stringify(entry.detail)]));
}
async function load() {
  const version = ++epoch;
  const role = $('org').selectedOptions[0]?.dataset.role;
  $('workspace').hidden = true;
  selected = workspace = null;
  for (const id of ['answer','invite-result','network-view','quality-view','scenarios','members','audit-log']) $(id).replaceChildren();
  $('edit').reset();
  $('review').reset();
  $('review').hidden = true;
  if (!role) { status('This account has no organisation membership.'); return; }
  status('Loading organisation…');
  const [data, admin] = await Promise.all([request(endpoint('workspace')), role === 'Admin' ? request(endpoint('admin')) : null]);
  if (version !== epoch) return;
  workspace = data;
  $('role').textContent = role;
  $('editor').hidden = role === 'Viewer';
  $('simulate').hidden = role === 'Viewer';
  $('admin').hidden = !admin;
  for (const option of document.querySelectorAll('.admin-only')) option.disabled = option.hidden = role !== 'Admin';
  if (admin) adminView(admin);
  const graph = buildGraph(workspace.audit);
  const name = id => graph.nodes.get(id)?.name ?? id;
  table($('network-view'), ['Supplier','Tier','Buyer','Source','Observed UTC','Trust'],
    graph.edges.filter(edge => edge.type === 'supplies').map(edge => [name(edge.from),graph.tiers.get(edge.from),name(edge.to),edge.source,edge.timestamp,edge.trust]));
  const suppliers = [...graph.tiers].filter(([,tier]) => tier > 0).sort((a,b) => b[1]-a[1]);
  $('supplier').replaceChildren(...suppliers.map(([id]) => new Option(name(id),id)));
  quality();
  for (const [index, result] of workspace.scenarios.entries()) {
    const detail = element('details');
    detail.open = index === 0;
    detail.append(element('summary',result.event.timestamp+' · '+name(result.event.org)+' · '+result.status+' · Simulated'));
    if (result.impact) impact(detail,result.impact);
    $('scenarios').append(detail);
  }
  if (!workspace.scenarios.length) $('scenarios').append(element('p','No scenarios have been run.'));
  $('workspace').hidden = false;
  status('');
}
async function signIn(user) {
  const previous = $('org').value;
  $('auth').hidden = true;
  $('org').replaceChildren(...user.memberships.map(org => {
    const option = new Option(org.name,org.id); option.dataset.role = org.role; return option;
  }));
  if (user.memberships.some(org => org.id === previous)) $('org').value = previous;
  await load();
}
async function run(action) {
  try { await action(); } catch (error) {
    if (error.status === 401) { $('workspace').hidden = true; $('auth').hidden = false; }
    status(error.message);
  }
}
function form(id, action) {
  $(id).addEventListener('submit', event => {
    event.preventDefault();
    const submit = event.submitter;
    if (submit) submit.disabled = true;
    status('Working…');
    run(() => action(Object.fromEntries(new FormData(event.currentTarget)),submit)).finally(() => {
      if (submit) submit.disabled = false;
    });
  });
}
form('auth-form',async (values,submit) => {
  await signIn(await request(submit?.value || 'login','POST',{ ...values, invite:inviteToken }));
  history.replaceState(null,'',location.pathname);
  $('auth-form').reset();
});
$('org').addEventListener('change',() => run(load));
$('filter').addEventListener('change',quality);
$('logout').addEventListener('click',() => run(async () => {
  await request('logout','POST',{});
  location.reload();
}));
form('simulate',async values => { await request(endpoint('scenario'),'POST',{...values,org:$('supplier').value}); await load(); });
form('ask',async values => {
  const version = epoch;
  const result = await request(endpoint('query'),'POST',values);
  if (version !== epoch) return;
  $('answer').replaceChildren(); impact($('answer'),result); status('');
});
form('edit',async values => { await request(endpoint('records/'+selected),'PATCH',{record:JSON.parse(values.record)}); await load(); });
form('import',async values => { await request(endpoint('import'),'POST',{records:JSON.parse(values.records)}); $('import').reset(); await load(); });
form('review',async values => { await request(endpoint('decision/'+selected),'POST',values); await load(); });
form('settings',async values => {
  const {name,pass,flag,quarantine} = values;
  await request(endpoint('settings'),'PATCH',{name,pass:Number(pass),flag:Number(flag),quarantine:Number(quarantine)});
  await signIn(await request('session'));
});
form('invite',async values => {
  const version = epoch;
  const result = await request(endpoint('invite'),'POST',values);
  if (version !== epoch) return;
  $('invite-result').replaceChildren(element('p',result.delivered
    ? 'Invitation sent to the configured test mailbox.'
    : 'Test delivery is unavailable. Copy this one-time invitation link.'));
  if (result.link) {
    const link = element('a',new URL(result.link,location.href).href);
    link.href = result.link; $('invite-result').append(link);
  }
  status('');
});
run(async () => {
  if (inviteToken) { $('auth').hidden = false; status('Enter the invited email and a password to accept your invitation.'); return; }
  try { await signIn(await request('session')); }
  catch (error) {
    $('auth').hidden = false;
    if (error.status === 401) status('Use a synthetic @example.test email to create a test workspace.');
    else throw error;
  }
});
