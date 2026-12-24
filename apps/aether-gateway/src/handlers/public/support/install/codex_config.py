import datetime
import json
import os
import pathlib
import re
import sys
import tempfile

try:
    import tomllib
except ImportError:  # Python < 3.11
    tomllib = None

path = pathlib.Path(sys.argv[1])
base_url = sys.argv[2].rstrip('/') + '/v1'
api_key, site_name, provider_name = sys.argv[3:6]
native_image_gen = sys.argv[6] == '1'
actor_header, actor_marker = sys.argv[7:9]
tokens = re.compile(sys.argv[9])
provider = 'model_providers.aether'
headers = provider + '.http_headers'
env_headers = provider + '.env_http_headers'
tables = {provider: [], headers: [], env_headers: []}
if native_image_gen:
    tables.update({'features': [], 'features.code_mode': []})


def quote(value):
    return json.dumps(value, ensure_ascii=False).replace('\x7f', '\\u007f')


def split_toml(text, separator):
    # Split only at top level. Strings and comments are single tokens.
    start = 0
    stack = []
    for match in tokens.finditer(text):
        token = match.group()
        if token in ('"', "'"):
            raise ValueError('Unterminated TOML string')
        if token in ('[', '{'):
            stack.append(']' if token == '[' else '}')
        elif token in (']', '}'):
            if not stack or stack.pop() != token:
                raise ValueError('Unexpected TOML delimiter')
        elif token == separator and not stack:
            yield text[start:match.start()]
            start = match.end()
    if stack:
        raise ValueError('Unclosed TOML table or array')
    if start < len(text):
        yield text[start:]


def without_comments(text):
    return tokens.sub(lambda m: '' if m.group().startswith('#') else m.group(), text).strip()


def key_parts(raw):
    return [part.strip().strip('"\'') for part in split_toml(raw, '.')]


def collect(section, statement):
    """Expand only managed tables, leaving unrelated settings in their original form."""
    raw_key, value = split_toml(statement, '=')
    raw_parts = list(split_toml(raw_key, '.'))
    parts = section + key_parts(raw_key)
    name = '.'.join(parts)
    value = value.strip()
    if parts == ['model_providers']:
        tables['model_providers'] = []
    if name in tables and all('.' not in part for part in parts):
        if name == 'features.code_mode' and value in ('true', 'false'):
            tables[name].append(('enabled', 'enabled = ' + value))
        elif value.startswith('{') and value.endswith('}'):
            for entry in split_toml(value[1:-1], ','):
                if entry.strip() and not collect(parts, entry.strip()):
                    tables[name].append(('', entry.strip()))
        else:
            raise ValueError('Expected a TOML table for ' + name)
        return True
    for depth in range(len(parts) - 1, len(section) - 1, -1):
        parent = '.'.join(parts[:depth])
        if parent not in tables or any('.' in part for part in parts[:depth]):
            continue
        key = '.'.join(parts[depth:])
        if parent in (headers, env_headers):
            key = key.lower()
        original_key = '.'.join(raw_parts[depth - len(section):]).strip()
        tables[parent].append((key, original_key + ' = ' + value))
        return True
    return False


def update_config(text):
    result = []
    section = []
    for line in split_toml(text, '\n'):
        statement = without_comments(line)
        if statement.startswith('['):
            section = key_parts(statement[1:-1]) if not statement.startswith('[[') else None
            if section and '.'.join(section) in tables and all('.' not in part for part in section):
                if section == ['model_providers', 'aether'] and result and result[-1].startswith('# Managed by '):
                    result.pop()
                continue
        elif statement and section is not None:
            if not section and key_parts(next(split_toml(statement, '='))) == ['model_provider']:
                continue
            if collect(section, statement):
                continue
        result.append(line)

    result.insert(0, 'model_provider = "aether"')
    while result and not result[-1].strip():
        result.pop()
    if tables.get('model_providers'):
        result.extend(['', '[model_providers]'])
        result.extend(line for _, line in tables['model_providers'])
    result.extend([
        '', '# Managed by ' + site_name, '[model_providers.aether]',
        'name = ' + provider_name,
        'base_url = ' + quote(base_url),
        'wire_api = "responses"',
        'requires_openai_auth = false',
        'experimental_bearer_token = ' + quote(api_key),
    ])
    for name in (headers, env_headers):
        entries = tables[name]
        if native_image_gen:
            entries = [(k, line) for k, line in entries if k != actor_header]
            if name == headers:
                actor = next((line for k, line in tables[name] if k == actor_header
                              and line.split('=', 1)[1].strip() not in ('""', "''")), None)
                entries.append((actor_header, actor or actor_header + ' = ' + quote(actor_marker)))
        if entries:
            result.extend(['', '[' + name + ']'])
            result.extend(line for _, line in entries)

    if native_image_gen:
        result.extend(['', '[features]'])
        result.extend(line for key, line in tables['features'] if key != 'image_generation')
        result.extend(['image_generation = true', '', '[features.code_mode]'])
        namespaces = []
        for key, line in tables['features.code_mode']:
            if key != 'direct_only_tool_namespaces':
                result.append(line)
                continue
            rhs = line.split('=', 1)[1].strip()
            if not rhs.startswith('[') or not rhs.endswith(']'):
                raise ValueError('Expected a namespace array')
            for item in split_toml(rhs[1:-1], ','):
                item = item.strip()
                if item and item not in ('"image_gen"', "'image_gen'"):
                    namespaces.append(item)
        namespaces.append('"image_gen"')
        result.append('direct_only_tool_namespaces = [' + ', '.join(namespaces) + ']')
    return '\n'.join(result) + '\n'


original = path.read_bytes() if path.exists() else None
text = (original or b'').decode('utf-8-sig')
if tomllib:
    tomllib.loads(text)
updated = update_config(text)
if tomllib:
    tomllib.loads(updated)
if original is not None and native_image_gen:
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    with path.with_name('config.toml.bak.' + stamp).open('xb') as backup:
        backup.write(original)
with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
    try:
        temp.write(updated.encode('utf-8'))
        temp.close()
        os.replace(temp.name, path)
    finally:
        if os.path.exists(temp.name):
            os.unlink(temp.name)
