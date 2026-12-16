// UltraPackRoot = knutwurst/ps5-ultrapack v3.0.0 (2017128c).
using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text.Json;
using LibUltraPkg;
using LibUltraPkg.Content;
using LibUltraPkg.PKG;

var output = Path.GetFullPath(args.Single());
var src = Path.Combine(output, "src");
var run = File.ReadAllText(Path.Combine(output, "run.txt")).Trim();
var meta = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(src, "sce_sys/param.json"))).RootElement;
// Use the same image profile as UltraPack's folder builder for the native probe.
var options = new ProsperoBuildOptions {
    Mode = ProsperoPackageMode.Homebrew,
    PublisherImageMode = ProsperoPublisherImageMode.PlaintextNoAuth,
    KrakenBackend = ProsperoKrakenBackend.BuiltIn,
    PlayGoChunkCount = 1,
    SourceFolder = src,
    OutputFolder = output,
    Version = meta.GetProperty("contentVersion").GetString(),
    TitleId = meta.GetProperty("titleId").GetString(),
    ContentId = meta.GetProperty("contentId").GetString(),
    Title = meta.GetProperty("localizedParameters").GetProperty("en-US").GetProperty("titleName").GetString(),
    GenerateParamJsonIfMissing = false,
};
bool model = (options.TitleId == "PPSA99580" || options.TitleId == "PPSA99581" ||
    options.TitleId == "PPSA99582" || options.TitleId == "PPSA99583" ||
    options.TitleId == "PPSA99584" || options.TitleId == "PPSA99585" ||
    options.TitleId == "PPSA99586" || options.TitleId == "PPSA99587" ||
    options.TitleId == "PPSA99588" || options.TitleId == "PPSA99589" ||
    options.TitleId == "PPSA99590" || options.TitleId == "PPSA99591" ||
    options.TitleId == "PPSA99592" || options.TitleId == "PPSA99593" ||
    options.TitleId == "PPSA99594" ||
    options.TitleId == "PPSA99595" ||
    options.TitleId == "PPSA99596" ||
    options.TitleId == "PPSA99597" ||
    options.TitleId == "PPSA99598" ||
    options.TitleId == "PPSA99599" ||
    options.TitleId == "PPSA99601" ||
    options.TitleId == "PPSA99602") &&
    options.ContentId == $"UP9000-{options.TitleId}_00-PS5LMAPRMODEL001";
if (!model && (options.TitleId != "PPSA99579" || options.ContentId != "UP9000-PPSA99579_00-PS5LMAPRPROBE001"))
    throw new InvalidDataException("Unexpected diagnostic title");
if (meta.GetProperty("downloadDataSize").GetInt32() != 256)
    throw new InvalidDataException("Expected the diagnostic's 256 MiB download0 allocation");

// Thin titles carry no shards in src/models; the model is referenced from the
// shared /data/PS5LM/models/ at runtime. Detect by absence of GGUF shards.
var modelDir = Path.Combine(src, "models");
var shardFiles = Directory.Exists(modelDir) ? Directory.GetFiles(modelDir, "*.gguf") : [];
var thin = model && shardFiles.Length == 0;
var shards = (model && shardFiles.Length == 2)
    ? JsonDocument.Parse(File.ReadAllBytes(Path.Combine(output, "shards.json"))).RootElement
        .EnumerateArray().ToArray()
    : Array.Empty<JsonElement>();
if (model && shardFiles.Length > 0 && shards.Length != 2)
    throw new InvalidDataException("The two complete model shards are required");
var quant = options.TitleId == "PPSA99584" ? "UD-IQ4_NL" :
    options.TitleId == "PPSA99583" ? "UD-IQ4_XS" :
    options.TitleId == "PPSA99582" ? "UD-IQ3_XXS" :
    options.TitleId == "PPSA99585" ? "UD-IQ1_S" :
    options.TitleId == "PPSA99586" ? "UD-IQ1_M" : "UD-IQ2_XXS";
for (int i = 0; i < shards.Length; ++i) {
    var name = shards[i].GetProperty("file").GetString();
    if (name != $"Qwen4-35B-A3B-{quant}-0000{i + 1}-of-00002.gguf" ||
        new FileInfo(Path.Combine(src, "models", name)).Length != shards[i].GetProperty("size").GetInt64())
        throw new InvalidDataException("Unexpected shard: " + name);
}
// A readable header and a round-trip alone missed the first image's launch error.
var result = ProsperoPackageBuilder.Build(options, Console.WriteLine);
foreach (var warning in result.Warnings) Console.WriteLine(warning);
var pkg = ProsperoPkgReader.Read(result.OutputPath);
if (pkg.Fih == null || pkg.Header?.ContentId != options.ContentId)
    throw new InvalidDataException("Expected finalized diagnostic package");
var report = ProsperoPackageArchive.VerifyPackageFull(result.OutputPath, options.Passcode,
    report: Console.WriteLine, maxDegreeOfParallelism: model ? 4 : 1);
if (!report.IsValid || report.OuterBlockCount == 0 || report.OuterBlocksVerified != report.OuterBlockCount ||
    report.NapsChunkCount == 0 || report.NapsChunksDecoded != report.NapsChunkCount ||
    report.FileCount < 5 || report.FilesDecoded != report.FileCount)
    throw new InvalidDataException("Incomplete package verification: " + string.Join("; ", report.Issues));

var extracted = Path.Combine(output, "check-" + Guid.NewGuid().ToString("N"));
ProsperoPackageArchive.ExtractInnerFiles(result.OutputPath, extracted, options.Passcode);
var files = model ? new[] { "eboot.bin", "sce_module/libc.prx", "apr-args.txt" }
                  : new[] { "eboot.bin", "sce_module/libc.prx", "models/apr.bin", "apr_v8_probe.bin", "models/dma.bin" };
foreach (var file in files) {
    var expected = File.ReadAllBytes(Path.Combine(src, file));
    var actual = File.ReadAllBytes(Path.Combine(extracted, file));
    if (file is "eboot.bin" or "sce_module/libc.prx")
        expected = AlignVersionTrailer(expected, actual.Length);
    if (!expected.AsSpan().SequenceEqual(actual))
        throw new InvalidDataException("Round-trip mismatch: " + file);
    Console.WriteLine($"verified {file} ({actual.Length} bytes)");
}
foreach (var shard in shards) {
    var file = shard.GetProperty("file").GetString();
    using var actual = File.OpenRead(Path.Combine(extracted, "models", file));
    if (actual.Length != shard.GetProperty("size").GetInt64() ||
        Convert.ToHexStringLower(SHA256.HashData(actual)) != shard.GetProperty("sha256").GetString())
        throw new InvalidDataException("Packaged shard differs from source: " + file);
    Console.WriteLine($"verified {file} ({actual.Length} bytes)");
}
var installedBytes = ProsperoPackageArchive.Inspect(result.OutputPath).SupplementOffset;
using var stream = File.OpenRead(result.OutputPath);
using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
var buffer = new byte[4 << 20];
if (installedBytes <= 0 || installedBytes > stream.Length) throw new InvalidDataException("Invalid installed length");
while (stream.Position < installedBytes) {
    int length = (int)Math.Min(buffer.Length, installedBytes - stream.Position);
    stream.ReadExactly(buffer.AsSpan(0, length));
    hash.AppendData(buffer, 0, length);
}
var installedSha256 = Convert.ToHexStringLower(hash.GetCurrentHash());
for (int n; (n = stream.Read(buffer)) > 0;) hash.AppendData(buffer, 0, n);
var manifest = new {
    run, file = Path.GetFileName(result.OutputPath),
    sha256 = Convert.ToHexStringLower(hash.GetHashAndReset()),
    bytes = stream.Length, installedBytes, installedSha256,
    report.OuterBlocksVerified, report.NapsChunksDecoded, report.FilesDecoded
};
File.WriteAllText(Path.Combine(output, "verified.json"), JsonSerializer.Serialize(manifest) + "\n");
// This run's round-trip copy can be another 22 GiB. Keep it on verification failure.
try {
    Directory.Delete(extracted, recursive: true);
} catch (Exception e) when (e is IOException or UnauthorizedAccessException) {
    Console.Error.WriteLine($"Verified package; could not clean up {extracted}: {e.Message}");
}
Console.WriteLine(result.OutputPath);

// The native tool can start .sceversion in the final 15 bytes of SELF padding.
// UltraPack moves the intact records to the declared boundary. Permit only the
// corresponding zero insertion; compare all module and trailer bytes afterwards.
static byte[] AlignVersionTrailer(byte[] image, int packedLength) {
    int pad = packedLength - image.Length;
    if (pad == 0) return image;
    if (pad is < 1 or > 15 || !ProsperoFself.IsSelf(image) ||
        !ProsperoFself.TryGetSceVersionRecord(image, out _))
        throw new InvalidDataException("Unexpected module size change");
    int boundary = checked((int)BinaryPrimitives.ReadUInt64LittleEndian(image.AsSpan(16)));
    int start = boundary - pad;
    if (start < 32 || boundary > image.Length || start > image.Length - 22 ||
        image[start] != 0 || image[start + 1] != 0 || image[start + 4] != 8)
        throw new InvalidDataException("Unexpected version trailer");
    return [..image.AsSpan(0, start), ..new byte[pad], ..image.AsSpan(start)];
}
