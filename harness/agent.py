"""The studio's chat agent: Claude Agent SDK, one resumable conversation per project.

What it may do is enforced by guard(), called from a PreToolUse hook on every tool call. It is a tool-level guard, not a
sandbox: shots.py is code the agent writes, and rendering runs it inside Blender.
SDK reference: https://code.claude.com/docs/en/agent-sdk/python and .../agent-sdk/permissions
"""
import contextlib
import importlib.util
import io
import json
import re
import shlex
from datetime import datetime
from pathlib import Path

import run
from harness import pipeline, settings, studio

FIELDS = [('ANTHROPIC_API_KEY', 'Anthropic API key', True)]      # as in providers: key, label, secret
MODEL = None                                                  # None: the SDK's default model
TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash', 'Skill']
STEPS = ('animatic', 'sheet', 'depth', 'handoff', 'compare')
CLAUDE_HOME = settings.HOME / 'claude'                        # sessions live here, apart from the user's own ~/.claude

PROMPT = '''You are the blockout and reskin agent for project {p} of this repo. Its files are in projects/{p}/, its renders
in out/{p}/. You can write only inside projects/{p}/, and Bash runs only `python run.py ...` commands, one at a time,
from the repo root.

Blockout stage (project unlocked): edit projects/{p}/shots.py against the DSL in harness/kit.py. Render with
`python run.py animatic --project {p} --shots <ids>`, make a contact sheet with `python run.py sheet --project {p} --shots
<ids>`, then Read the PNG it prints, look at it, and report what you saw, including what is wrong.
Scenes stage (project locked): the blockout is final. Refine projects/{p}/reskin.json and build packages with
`python run.py handoff --project {p} --shots <ids> --model <seedance|gemini|wan>`.

BRIEF.md holds the story and TRIALS.md the verdicts on earlier model runs: read them before proposing anything.
The project is currently {stage}. Keep replies short; the user reads them in a chat panel.'''


def missing():
    """What keeps the agent from running: 'sdk_missing', 'no_key', or None."""
    if not importlib.util.find_spec('claude_agent_sdk'):
        return 'sdk_missing'
    return None if settings.get('ANTHROPIC_API_KEY') else 'no_key'


def available():
    return missing() is None


# ---------- permissions ----------

def guard(project, tool, args):
    """Why this tool call is not allowed, or None when it is."""
    if tool == 'Skill':
        return None
    if tool in ('Read', 'Glob', 'Grep'):
        return guard_read(tool, args)
    if tool in ('Edit', 'Write'):
        return guard_write(project, args['file_path'])
    if tool == 'Bash':
        return guard_command(project, args['command'])
    return f'The {tool} tool is not available here.'


def guard_read(tool, args):
    path = (pipeline.ROOT / (args.get('file_path') or args.get('path') or '.')).resolve()
    pattern = args.get('pattern', '') if tool == 'Glob' else ''
    if not path.is_relative_to(pipeline.ROOT) or '..' in pattern or Path(pattern).anchor:
        return 'Only files inside this repo can be read.'
    if path.is_relative_to(settings.HOME) or path.name.lower().startswith('.env') and path.name != '.env.example':
        return 'That file holds credentials.'
    if tool == 'Grep' and path == pipeline.ROOT:              # a glob filter there would reach the ignored settings file
        return 'Give Grep a path: a folder such as harness or projects.'


def guard_write(project, file_path):
    home = pipeline.ROOT / 'projects' / project
    path = (pipeline.ROOT / file_path).resolve()
    if not path.is_relative_to(home) or not re.fullmatch(r'[\w-]+\.(py|md|json|txt)', path.name):
        return f'Writes are limited to .py, .md, .json and .txt files in projects/{project}/.'
    if path.name.lower() == 'project.json':
        return 'project.json holds the lock, which only the user changes, in the studio.'
    if path.suffix.lower() == '.py' and studio.locked(project):
        return ('The blockout is locked: shots.py cannot be edited. Work on reskin.json and handoff packages, '
                'or ask the user to unlock it.')


def guard_command(project, command):
    refusal = 'Bash is limited to a single plain `python run.py ...` command: ' + ', '.join(STEPS) + '.'
    if not re.fullmatch(r'''python run\.py [\w ./,:=\-"']+''', command.strip()):
        return refusal                                        # no chaining, redirection, substitution or globbing
    try:
        with contextlib.redirect_stderr(io.StringIO()) as usage, contextlib.redirect_stdout(usage):
            a = run.parser().parse_args(shlex.split(command)[2:])
    except (SystemExit, ValueError):
        return f'{refusal} {usage.getvalue()[-300:]}'
    if a.step not in STEPS:
        return refusal
    if getattr(a, 'project', project) != project:
        return f'Work on --project {project} only.'
    if a.step == 'compare' and not (pipeline.ROOT / a.out).resolve().is_relative_to(pipeline.OUT / project):
        return f'Write the comparison somewhere in out/{project}/.'


# ---------- conversation ----------

def history(project):
    return studio.read_json(pipeline.OUT / project / 'chat.json', {'session': None, 'messages': []})


def summary(args):
    text = next((str(args[k]) for k in ('command', 'file_path', 'pattern', 'skill') if args.get(k)), '')
    return text.replace(str(pipeline.ROOT), '').lstrip('\\/')[:160]


async def chat(project, message):
    """One user turn. Yields the events of the /chat stream and saves the exchange."""
    from claude_agent_sdk import (AssistantMessage, ClaudeAgentOptions, HookMatcher, ResultMessage, StreamEvent,
                                  SystemMessage, ToolResultBlock, ToolUseBlock, UserMessage, query)

    async def check(data, tool_use_id, context):
        reason = guard(project, data['tool_name'], data['tool_input'])
        return {'hookSpecificOutput': {'hookEventName': 'PreToolUse', 'permissionDecision': 'deny' if reason else 'allow',
                                       **({'permissionDecisionReason': reason} if reason else {})}}

    past = history(project)
    session = past['session'] if any(CLAUDE_HOME.glob(f'projects/*/{past["session"]}.jsonl')) else None
    options = ClaudeAgentOptions(
        cwd=pipeline.ROOT, model=MODEL, tools=TOOLS, resume=session, setting_sources=['project'], strict_mcp_config=True,
        system_prompt={'type': 'preset', 'preset': 'claude_code', 'append': PROMPT.format(
            p=project, stage='LOCKED' if studio.locked(project) else 'unlocked')},
        # a hook sees every call, even those a settings file would pre-approve; if it fails, the call is blocked
        hooks={'PreToolUse': [HookMatcher(hooks=[check], on_failure='block')]},
        include_partial_messages=True,
        env={'ANTHROPIC_API_KEY': settings.get('ANTHROPIC_API_KEY'), 'FAL_KEY': '', 'CLAUDE_CONFIG_DIR': str(CLAUDE_HOME),
             'BASH_DEFAULT_TIMEOUT_MS': '1200000', 'BASH_MAX_TIMEOUT_MS': '1200000'})       # renders are slow in Docker

    def now():
        return datetime.now().astimezone().isoformat(timespec='seconds')
    past['messages'].append({'role': 'user', 'text': message, 'tools': [], 'created': now()})
    reply = {'role': 'assistant', 'text': '', 'tools': [], 'created': now()}
    past['messages'].append(reply)
    changing = set()                                          # running calls that may change files or renders
    try:
        async for m in query(prompt=message, options=options):
            if isinstance(m, SystemMessage) and m.subtype == 'init':
                past['session'] = m.data['session_id']
            elif isinstance(m, StreamEvent):
                text = ''
                if m.event['type'] == 'content_block_start' and m.event['content_block']['type'] == 'text' and reply['text']:
                    text = '\n\n'
                elif m.event['type'] == 'content_block_delta' and m.event['delta']['type'] == 'text_delta':
                    text = m.event['delta']['text']
                if text:
                    reply['text'] += text
                    yield {'type': 'text', 'text': text}
            elif isinstance(m, AssistantMessage):
                for block in m.content:
                    if isinstance(block, ToolUseBlock):
                        blocked = guard(project, block.name, block.input)
                        call = {'name': block.name, 'summary': summary(block.input) + (f' (blocked: {blocked})' if blocked else '')}
                        reply['tools'].append(call)
                        yield {'type': 'tool', **call}
                        if block.name in ('Edit', 'Write', 'Bash') and not blocked:
                            changing.add(block.id)
            elif isinstance(m, UserMessage) and isinstance(m.content, list):
                if any(isinstance(b, ToolResultBlock) and b.tool_use_id in changing for b in m.content):
                    yield {'type': 'state'}
            elif isinstance(m, ResultMessage) and m.is_error:
                raise RuntimeError(m.result or '; '.join(m.errors or []) or m.subtype)
    except Exception as e:                                    # whatever went wrong, the user must see it in the chat
        reply['error'] = str(e)
        yield {'type': 'error', 'message': str(e)}
    finally:
        studio.write_json(pipeline.OUT / project / 'chat.json', past)
    yield {'type': 'done'}


def sse(event):
    return f'data: {json.dumps(event, ensure_ascii=False)}\n\n'
