import { Data, NtExecutable, NtExecutableResource, Resource } from "resedit";
import { desktopProduct } from "./build";

export function windowsLauncher(binary: Buffer, icon: Buffer, version: string) {
  const numeric = version.split(/[-+]/, 1)[0];
  if (
    !/^\d+\.\d+\.\d+$/.test(numeric) ||
    numeric.split(".").some((part) => Number(part) > 65535)
  )
    throw new Error("Windows 版本号需要三个 0 到 65535 之间的整数。");

  const exe = NtExecutable.from(binary, { ignoreCert: true });
  exe.newHeader.optionalHeader.subsystem = 2;
  const resources = NtExecutableResource.from(exe);
  const { entries } = resources;
  const versions = Resource.VersionInfo.fromEntries(entries);
  if (!versions.length) throw new Error("缺少 Windows 版本资源。");
  for (const info of versions) {
    info.setFileVersion(numeric);
    info.setProductVersion(numeric);
    for (const language of info.getAllLanguagesForStringValues()) {
      info.setStringValues(language, {
        FileVersion: version,
        ProductVersion: version,
        CompanyName: desktopProduct + " contributors",
        ProductName: desktopProduct,
        FileDescription: desktopProduct,
        InternalName: desktopProduct,
        OriginalFilename: desktopProduct + ".exe",
      });
    }
    info.outputToResourceEntries(entries);
  }

  const icons = Data.IconFile.from(icon).icons.map(({ data }) => data);
  for (const group of Resource.IconGroupEntry.fromEntries(entries))
    Resource.IconGroupEntry.replaceIconsForResource(
      entries,
      group.id,
      group.lang,
      icons,
    );
  resources.outputResource(exe);
  return Buffer.from(exe.generate());
}
