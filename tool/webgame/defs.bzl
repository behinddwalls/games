"""Rules for games that run in the browser and install to a phone's Home Screen."""

load("@aspect_rules_js//js:defs.bzl", "js_binary")

def _pack(ctx, entries, inputs, template = None):
    out = ctx.actions.declare_directory(ctx.label.name)
    args = ctx.actions.args()
    args.add(out.path)
    args.add(template.path if template else "-")
    args.add_all(entries)
    ctx.actions.run(
        executable = ctx.executable._pack,
        arguments = [args],
        inputs = inputs + ([template] if template else []),
        outputs = [out],
        env = {"BAZEL_BINDIR": "."},
        mnemonic = "PackWeb",
    )
    return [DefaultInfo(files = depset([out]), runfiles = ctx.runfiles([out]))]

def _web_game_impl(ctx):
    root = ctx.label.package + "/web/"
    entries = []
    inputs = []
    for f in ctx.files.srcs:
        if not f.short_path.startswith(root):
            fail("%s must be inside %s" % (f.short_path, root))
        entries.append("%s=%s" % (f.path, f.short_path[len(root):]))
        inputs.append(f)
    for target, dest in ctx.attr.libs.items():
        f = target[DefaultInfo].files.to_list()[0]
        entries.append("%s=%s" % (f.path, dest))
        inputs.append(f)
    return _pack(ctx, entries, inputs, ctx.file._sw)

web_game = rule(
    implementation = _web_game_impl,
    doc = """Packs a game's web/ folder into a directory that works offline.

It adds a sw.js that stores every file on the phone. The version in it comes from the files'
contents, so phones download a new copy exactly when something changed.""",
    attrs = {
        "srcs": attr.label_list(allow_files = True, mandatory = True),
        "libs": attr.label_keyed_string_dict(
            allow_files = True,
            doc = "Files from outside the game, with the path that each one gets in it.",
        ),
        "_pack": attr.label(default = "//tool/webgame:pack", executable = True, cfg = "exec"),
        "_sw": attr.label(default = "//tool/webgame:sw.template.js", allow_single_file = True),
    },
)

def _web_site_impl(ctx):
    index = ctx.file.index
    entries = ["%s=index.html" % index.path]
    inputs = [index]
    for target, dest in ctx.attr.games.items():
        d = target[DefaultInfo].files.to_list()[0]
        entries.append("%s=%s" % (d.path, dest))
        inputs.append(d)
    return _pack(ctx, entries, inputs)

_web_site = rule(
    implementation = _web_site_impl,
    attrs = {
        "index": attr.label(allow_single_file = True, mandatory = True),
        "games": attr.label_keyed_string_dict(mandatory = True),
        "_pack": attr.label(default = "//tool/webgame:pack", executable = True, cfg = "exec"),
    },
)

def web_site(name, **kwargs):
    """Puts games into one site, each in its own folder. `<name>.serve` runs it locally."""
    _web_site(name = name, **kwargs)
    js_binary(
        name = name + ".serve",
        entry_point = "//tool/webgame:serve.js",
        data = [":" + name, "//:package_json"],
        args = ["$(rootpath :%s)" % name],
        copy_data_to_bin = False,
    )
