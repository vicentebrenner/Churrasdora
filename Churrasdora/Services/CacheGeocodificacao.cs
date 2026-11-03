using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace Churrasdora.Business.Services;

public sealed class CacheGeocodificacao() : MemoryCache(Options.Create(new MemoryCacheOptions { SizeLimit = 1024 }));
