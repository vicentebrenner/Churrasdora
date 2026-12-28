using System.Net;
using System.Net.Sockets;

namespace Churrasdora.Business.Services;

public static class IpDoCliente
{
    // Em IPv6 cada casa recebe um /64 inteiro: contar por endereço deixaria trocar o final e escapar do limite.
    public static string Rede(IPAddress? ip)
    {
        if (ip == null) return "desconhecido";
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (ip.AddressFamily != AddressFamily.InterNetworkV6) return ip.ToString();
        return new IPAddress([.. ip.GetAddressBytes().Take(8), .. new byte[8]]) + "/64";
    }
}
