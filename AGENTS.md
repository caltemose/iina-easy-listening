# Easy Listening for IINA development

## Access boundaries

- Keep all development work inside this project directory. Read and edit only relevant project files. Do not follow links outside the project, inspect personal files, browse unrelated directories or enumerate running applications or processes.
- Use only sandboxed commands for local development and automated tests. Keep generated files, caches and test fixtures inside the project. Do not use existing approvals to run outside the sandbox.
- Do not request elevated execution without discussing the exact need, scope and alternatives with the user first. Wait for explicit agreement before requesting an exception.
- Do not use desktop or browser automation, inspect windows, record the screen or audio, or launch, control or quit GUI applications.
- Do not change system or application preferences, permissions, sandbox configuration or installed plugin links. The user manages these.
- The user-approved runtime exception is limited to the separately packaged plugin when the user runs it in IINA. Its media access module may open current local playlist FLAC and MP3 entries read-only for bounded metadata and embedded artwork reads. No directory scans, external programs, network requests, persistent metadata or media writes. Keep the linked development manifest permission-free. This does not expand agent access or authorize running IINA.
- Public documentation and upstream source may be consulted through web search. Keep private project content, paths and media details out of queries.

## Workflow

- Develop the plugin in `plugin/`. Keep dependencies minimal and preserve native video behavior.
- Run `node --test` from the project root for automated checks. Review scripts before running them for side effects outside the project.
- The user handles all manual IINA testing, including launching IINA, reloading the plugin, opening media and checking window behavior. Provide brief steps and expected results. Use only feedback and screenshots the user chooses to share.
- Distinguish automated results, source findings and user-confirmed behavior. Do not claim live verification based on mocks.
- If a task reaches an access boundary, explain the limitation and offer a user-run check. Do not work around it through another tool or through plugin code.
