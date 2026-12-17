#!/usr/bin/env python3
"""Run Eventify browser E2E suites against an isolated local stack.

Creates a disposable PostgreSQL cluster, applies migrations, seeds minimal data,
generates fixture files required by frontend/e2e specs, starts backend+frontend,
runs requested suites, then cleans up owned processes/artifacts.
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import signal
import socket
import subprocess
import sys
import tempfile
import time
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / 'backend'
FRONTEND = ROOT / 'frontend'
VENV_PY = BACKEND / '.venv' / 'bin' / 'python'


def run(cmd, **kw):
    print('+', ' '.join(cmd), flush=True)
    return subprocess.run(cmd, check=True, **kw)


def popen(cmd, **kw):
    print('+', ' '.join(cmd), flush=True)
    return subprocess.Popen(cmd, **kw)


def wait_http(url, timeout=60):
    import urllib.request
    end = time.time() + timeout
    last = None
    while time.time() < end:
        try:
            with urllib.request.urlopen(url, timeout=3) as r:
                if r.status < 500:
                    return
        except Exception as e:
            last = e
        time.sleep(0.5)
    raise RuntimeError(f'not ready: {url} ({last})')


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1',0)); p=s.getsockname()[1]; s.close(); return p


def make_pg(tmp: Path):
    initdb = '/usr/lib/postgresql/18/bin/initdb'
    pgctl = '/usr/lib/postgresql/18/bin/pg_ctl'
    data = tmp/'pgdata'; data.mkdir()
    run([initdb,'-D',str(data),'--auth=trust','--username=postgres'], stdout=subprocess.DEVNULL)
    port = free_port()
    (data/'postgresql.conf').write_text(f"listen_addresses=''\nunix_socket_directories='{tmp}'\nport={port}\nmax_connections=50\nfsync=off\nsynchronous_commit=off\nfull_page_writes=off\n")
    run([pgctl,'-D',str(data),'-l',str(tmp/'pg.log'),'-w','start'])
    run(['/usr/bin/createdb','-h',str(tmp),'-p',str(port),'-U','postgres','eventify_e2e'])
    return port, pgctl, data


def pg_stop(pgctl, data):
    subprocess.run([pgctl,'-D',str(data),'-m','fast','stop'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def seed(db_url, tmp: Path, frontend_url: str):
    env = os.environ.copy()
    env.update({
        'DATABASE_URL': db_url,
        'EVENTIFY_JWT_SECRET': secrets.token_hex(32),
        'EVENTIFY_QR_SECRET': secrets.token_hex(32),
        'FRONTEND_URL': frontend_url,
        'FRONTEND_BASE_URL': frontend_url,
        'DEBUG': 'false',
        'EMAIL_PROVIDER': 'none',
        'AUTH_RATE_LIMIT_ENABLED': 'true',
        'API_RATE_LIMIT_ENABLED': 'true',
    })
    run([str(VENV_PY),'-m','alembic','upgrade','head'], cwd=str(BACKEND), env=env)
    code = r"""
import json, os
from datetime import datetime, timedelta, UTC
from decimal import Decimal
from pathlib import Path
from app.db.session import SessionLocal
from app.core.security import hash_password
from app.models.user import User, UserRole
from app.models.category import Category
from app.models.venue import Venue
from app.models.event import Event, EventStatus, EventType
from app.models.registration import TicketType, Registration, RegistrationStatus
from app.models.ticket import Ticket, TicketStatus
from app.models.organizer import Organizer
from app.services.qr_service import build_qr_payload, encode_qr_token, make_qr_png_bytes

out = Path(os.environ['E2E_OUT'])
db=SessionLocal()
try:
    admin=User(full_name='Admin Test',email='admin.test@example.com',password_hash=hash_password('StrongPass123!'),role=UserRole.ADMIN.value,is_active=True,email_verified=True)
    org=User(full_name='Demo Organizer',email='demo.organizer@example.com',password_hash=hash_password('DemoOrganizer123!'),role=UserRole.ORGANIZER.value,is_active=True,email_verified=True)
    att=User(full_name='Fixture Attendee',email='fixture.attendee@example.com',password_hash=hash_password('StrongPass123!'),role=UserRole.ATTENDEE.value,is_active=True,email_verified=True)
    db.add_all([admin,org,att]); db.flush()
    db.add(Organizer(user_id=org.id, organization_name='Demo Org', description='demo', is_verified=True))
    cat_music=Category(name='Music',slug='music',description='Music')
    cat_tech=Category(name='Technology',slug='technology',description='Tech')
    db.add_all([cat_music,cat_tech]); db.flush()
    venue=Venue(name='Indiranagar Club',address='12th Main',city='Bengaluru',state='KA',country='India',postal_code='560038',capacity=500,is_active=True)
    db.add(venue); db.flush()
    now=datetime.now(UTC)
    # Event 20-like Winter Light Festival (paid, future, has tickets) id will be assigned; we expose it.
    winter=Event(title='Winter Light Festival',slug='winter-light-festival',description='Winter fest',short_description='Lights and music',event_type=EventType.PHYSICAL.value,status=EventStatus.PUBLISHED.value,start_time=now+timedelta(days=20),end_time=now+timedelta(days=20,hours=4),capacity=200,available_seats=198,is_free=False,is_featured=True,category_id=cat_music.id,venue_id=venue.id,organizer_id=org.id)
    founders=Event(title='Founders & Coffee Meetup',slug='founders-coffee-meetup',description='Free meetup',short_description='Coffee',event_type=EventType.PHYSICAL.value,status=EventStatus.PUBLISHED.value,start_time=now+timedelta(days=10),end_time=now+timedelta(days=10,hours=2),capacity=100,available_seats=100,is_free=True,is_featured=False,category_id=cat_tech.id,venue_id=venue.id,organizer_id=org.id)
    extra=[]
    for i in range(1,15):
        extra.append(Event(title=f'Extra Event {i}',slug=f'extra-event-{i}',description='Extra',short_description='Extra',event_type=EventType.PHYSICAL.value,status=EventStatus.PUBLISHED.value,start_time=now+timedelta(days=30+i),end_time=now+timedelta(days=30+i,hours=2),capacity=50,available_seats=50,is_free=(i%2==0),is_featured=False,category_id=cat_tech.id,venue_id=venue.id,organizer_id=org.id))
    db.add_all([winter,founders,*extra]); db.flush()
    tt_w=TicketType(event_id=winter.id,name='Standard',price=Decimal('599.00'),quantity=200,is_active=True)
    tt_f=TicketType(event_id=founders.id,name='Free Entry',price=Decimal('0.00'),quantity=100,is_active=True)
    db.add_all([tt_w,tt_f]); db.flush()
    # Create a confirmed registration with 2 tickets for winter for QR tests/manual check-in
    reg=Registration(user_id=att.id,event_id=winter.id,ticket_type_id=tt_w.id,registration_number='REG-E2E-0001',status=RegistrationStatus.CONFIRMED.value,quantity=2,unit_price=Decimal('599.00'),total_amount=Decimal('1198.00'),payment_status='paid',payment_amount=Decimal('1198.00'))
    db.add(reg); db.flush()
    tickets=[]
    for i in range(2):
        t=Ticket(registration_id=reg.id,event_id=winter.id,ticket_type_id=tt_w.id,user_id=att.id,ticket_number=f'TKT-E2E-{i+1:04d}',qr_token='',status=TicketStatus.ACTIVE.value)
        db.add(t); tickets.append(t)
    db.flush()
    for t in tickets:
        payload=build_qr_payload(ticket_id=t.id,event_id=winter.id,registration_number=reg.registration_number)
        t.qr_token=encode_qr_token(payload)
    # reduce availability to reflect registration
    winter.available_seats = 200-2
    tt_w.quantity = 200
    db.commit()

    qr_bytes=make_qr_png_bytes(tickets[0].qr_token)
    qr_path=out/'qr-fixture.png'
    qr_path.write_bytes(qr_bytes)

    fixture = {
        'eventId': winter.id,
        'registrationId': reg.id,
        'ticket_ids': [t.id for t in tickets],
        'organizer': ['demo.organizer@example.com','DemoOrganizer123!'],
        'admin': ['admin.test@example.com','StrongPass123!'],
        'attendee': ['fixture.attendee@example.com','StrongPass123!']
    }
    (out/'fixture.json').write_text(json.dumps(fixture))
    (out/'ui_fixture.json').write_text(json.dumps(fixture))
    (out/'organizer.txt').write_text('demo.organizer@example.com\nDemoOrganizer123!\n')
    print(json.dumps(fixture))
finally:
    db.close()
"""
    env['E2E_OUT']=str(tmp)
    res = subprocess.run([str(VENV_PY),'-c',code], cwd=str(BACKEND), env=env, text=True, capture_output=True)
    print(res.stdout)
    print(res.stderr)
    res.check_returncode()
    # last line is fixture json
    line = [l for l in res.stdout.splitlines() if l.strip().startswith('{')][-1]
    return json.loads(line)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--suite', action='append', default=[], help='browser-smoke|authenticated|email|responsive|scanner|ui-light|ui-dark|axe')
    ap.add_argument('--keep', action='store_true')
    args=ap.parse_args()
    suites = args.suite or ['browser-smoke']
    tmp = Path(tempfile.mkdtemp(prefix='eventify-e2e-'))
    print('TMP', tmp)
    frontend_port = free_port()
    backend_port = free_port()
    frontend_url = f'http://127.0.0.1:{frontend_port}'
    api_url = f'http://127.0.0.1:{backend_port}/api/v1'
    procs=[]
    pgctl=data=None
    try:
        port, pgctl, data = make_pg(tmp)
        db_url = f'postgresql+psycopg://postgres@/eventify_e2e?host={tmp}&port={port}'
        fixture = seed(db_url, tmp, frontend_url)
        env = os.environ.copy()
        env.update({
            'DATABASE_URL': db_url,
            'EVENTIFY_JWT_SECRET': secrets.token_hex(32),
            'EVENTIFY_QR_SECRET': secrets.token_hex(32),
            'FRONTEND_URL': frontend_url,
            'FRONTEND_BASE_URL': frontend_url,
            'CORS_ORIGINS': frontend_url,
            'DEBUG':'false',
            'EMAIL_PROVIDER':'none',
            'AUTH_RATE_LIMIT_ENABLED':'true',
            'API_RATE_LIMIT_ENABLED':'true',
        })
        # build frontend with API base
        fe_env = os.environ.copy(); fe_env['VITE_API_BASE_URL']=api_url
        run(['npm','run','build'], cwd=str(FRONTEND), env=fe_env)
        # SPA server
        spa = tmp/'spa.py'
        spa.write_text("import os,sys\nfrom http.server import SimpleHTTPRequestHandler, HTTPServer\nclass H(SimpleHTTPRequestHandler):\n def do_GET(self):\n  p=self.translate_path(self.path)\n  if not os.path.exists(p) or os.path.isdir(p): self.path='/index.html'\n  return super().do_GET()\nos.chdir(sys.argv[1])\nHTTPServer(('127.0.0.1',int(sys.argv[2])),H).serve_forever()\n")
        procs.append(popen([sys.executable,str(spa),str(FRONTEND/'dist'),str(frontend_port)], stdout=open(tmp/'frontend.log','w'), stderr=subprocess.STDOUT))
        procs.append(popen([str(VENV_PY),'-m','uvicorn','main:app','--host','127.0.0.1','--port',str(backend_port)], cwd=str(BACKEND), env=env, stdout=open(tmp/'backend.log','w'), stderr=subprocess.STDOUT))
        wait_http(api_url+'/health', 60)
        wait_http(frontend_url+'/', 30)
        base_env = os.environ.copy()
        base_env.update({
            'E2E_BASE_URL': frontend_url,
            'E2E_API_URL': api_url,
            'E2E_FIXTURE_PATH': str(tmp/'fixture.json'),
            'E2E_UI_FIXTURE': str(tmp/'ui_fixture.json'),
            'E2E_ORGANIZER_FILE': str(tmp/'organizer.txt'),
            'E2E_QR_FIXTURE_PATH': str(tmp/'qr-fixture.png'),
            'E2E_MAIL_DIR': str(tmp/'mail'),
            'E2E_PG_SOCKET': str(tmp),
            'E2E_PG_PORT': str(port),
        })
        (tmp/'mail').mkdir(exist_ok=True)
        results=[]
        def run_node(cmd, envv=base_env):
            r=subprocess.run(cmd, cwd=str(ROOT), env=envv, text=True)
            results.append((cmd, r.returncode))
            return r.returncode
        for suite in suites:
            if suite=='browser-smoke':
                run_node(['node','frontend/e2e/browser-smoke.mjs'])
            elif suite=='authenticated':
                run_node(['node','frontend/e2e/authenticated.spec.mjs'])
            elif suite=='email':
                # email.spec expects loopback api and its own api server from email_preview.py
                # start preview API on separate port
                mail_port=free_port(); mail_api=f'http://127.0.0.1:{mail_port}/api/v1'
                mail_env=env.copy(); mail_env.update({'E2E_BASE_URL':frontend_url,'E2E_API_URL':mail_api,'E2E_PG_SOCKET':str(tmp),'E2E_PG_PORT':str(port),'E2E_MAIL_DIR':str(tmp/'mail')})
                mail_proc=popen([str(VENV_PY),'-m','tests.email_preview'], cwd=str(BACKEND), env=mail_env, stdout=open(tmp/'mail_api.log','w'), stderr=subprocess.STDOUT)
                procs.append(mail_proc)
                wait_http(mail_api.replace('/api/v1','/docs'), 60)
                e=base_env.copy(); e.update({'E2E_API_URL':mail_api})
                run_node(['node','frontend/e2e/email.spec.mjs'], e)
                mail_proc.terminate()
            elif suite=='responsive':
                run_node(['node','frontend/e2e/responsive-axe.mjs'])
            elif suite=='scanner':
                run_node(['node','frontend/e2e/responsive-axe.mjs','--scanner'])
            elif suite=='ui-light':
                e=base_env.copy(); e['E2E_THEMES']='light'; e['E2E_WIDTHS']='1440,768,360'
                run_node(['node','frontend/e2e/ui-accessibility.mjs'], e)
            elif suite=='ui-dark':
                e=base_env.copy(); e['E2E_THEMES']='dark'; e['E2E_WIDTHS']='1440,768,360'
                run_node(['node','frontend/e2e/ui-accessibility.mjs'], e)
            elif suite=='axe':
                run_node(['node','frontend/e2e/axe-check.mjs'])
            else:
                print('unknown suite', suite); results.append((suite,2))
        print('RESULTS', results)
        failed=[r for r in results if r[1]!=0]
        return 1 if failed else 0
    finally:
        for p in procs:
            try: p.terminate()
            except Exception: pass
        time.sleep(1)
        for p in procs:
            try: p.kill()
            except Exception: pass
        if pgctl and data:
            pg_stop(pgctl,data)
        if not args.keep:
            subprocess.run(['rm','-rf',str(tmp)], check=False)
            print('CLEANED', tmp)
        else:
            print('KEPT', tmp)

if __name__=='__main__':
    raise SystemExit(main())
