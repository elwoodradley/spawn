# Arch and Omarchy packages

Two package recipes for the Arch User Repository (AUR):

- `spawn-ide-bin` installs the prebuilt release. Nothing is compiled, so it
  takes seconds. This is the one to point beginners at.
- `spawn-ide` builds from the tagged source. It needs Rust and Node and takes
  several minutes.

Neither is published yet. The checksums in both recipes are those of the
`v0.1.0` tag and of the files in its release, and both were built with
`makepkg` on Omarchy. `spawn-ide-bin` can only be installed by others once
the GitHub release is published (a draft's files are not public).

## Publishing (once per release)

1. Publish the GitHub release for the tag (the Release workflow leaves it as
   a draft with the bundles attached).
2. For a new version, set `pkgver` in each folder, then fill in the
   checksums and regenerate the metadata (for 0.1.0 this is already done):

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
