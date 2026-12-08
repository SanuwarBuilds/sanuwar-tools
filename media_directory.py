"""Public media index and authenticated publication settings."""
import json
from functools import lru_cache
from pathlib import Path
from threading import Lock

from flask import abort, make_response, redirect, render_template, request, url_for

VISIBILITY = 'data/media_visibility.json'
write_lock = Lock()


@lru_cache(maxsize=1)
def catalog():
    return json.loads(Path(__file__).with_name('data').joinpath('media_directory.json').read_text())


def install(app, login_required, read, write, config_path):
    @app.get('/media-directory/')
    @app.get('/media-directory/<category>/')
    def media_directory(category=None):
        if (read(config_path) or {}).get('mediaDirectoryEnabled', True) is not True:
            abort(404)
        hidden = read(VISIBILITY)
        if hidden is None:
            abort(503)
        groups = []
        for group in catalog():
            if group['id'] in hidden:
                continue
            sites = [site for site in group['sites'] if site['id'] not in hidden]
            if sites:
                groups.append(dict(group, sites=sites))
        selected = next((group for group in groups if group['id'] == category), None)
        if category and selected is None:
            abort(404)
        response = make_response(render_template('media_directory.html', groups=groups, selected=selected))
        response.cache_control.no_store = True
        return response

    @app.route('/admin/media-directory', methods=['GET', 'POST'])
    @login_required
    def admin_media_directory():
        groups = catalog()
        if request.method == 'POST':
            target = request.form.get('target', '')
            state = request.form.get('enabled')
            valid = {group['id'] for group in groups}
            valid.update(site['id'] for group in groups for site in group['sites'])
            if state not in ('0', '1') or target not in valid | {'directory'}:
                abort(400)
            with write_lock:
                path = config_path if target == 'directory' else VISIBILITY
                settings = read(path)
                if settings is None:
                    abort(503)
                if target == 'directory':
                    settings['mediaDirectoryEnabled'] = state == '1'
                elif state == '1':
                    settings.pop(target, None)
                else:
                    settings[target] = True
                write(path, settings)
            group_id = request.form.get('group', '')
            anchor = f'{group_id}-{target}' if group_id else target
            return redirect(url_for('admin_media_directory', group=group_id, _anchor=anchor), code=303)
        return render_template('admin_media_directory.html', groups=groups,
                               hidden_targets=read(VISIBILITY) or {},
                               expanded=request.args.get('group', ''))
