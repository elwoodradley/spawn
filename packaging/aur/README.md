# Arch and Omarchy packages

Two package recipes for the Arch User Repository (AUR):

- `spawn-ide-bin` installs the prebuilt release. Nothing is compiled, so it
  takes seconds. This is the one to point beginners at.
- `spawn-ide` builds from the tagged source. It needs Rust and Node and takes
  several minutes.

Neither is published yet. Both refer to a `v0.1.0` tag and release that must
exist first.

## Publishing (once per release)

1. Publish the GitHub release for the tag (the Release workflow leaves it as
   a draft with the bundles attached).
2. In each folder, fill in the checksums and regenerate the metadata:

   ```
   updpkgsums
   makepkg --printsrcinfo > .SRCINFO
   ```

3. Check that it builds and installs on a clean machine:

   ```
   makepkg -si
   ```

4. Push the folder's `PKGBUILD` and `.SRCINFO` to
   `ssh://aur@aur.archlinux.org/<pkgname>.git`. This needs an AUR account with
   an SSH key; the first push creates the package.

After that, installing on Omarchy or any Arch system is:

```
yay -S spawn-ide-bin
```

## Notes

- The package name is `spawn-ide` because a bare `spawn` is too generic for
  the AUR. The command it installs is still `spawn`.
- `uv` and `pyright` are optional dependencies. SPAWN works without them and
  says what each would add.
