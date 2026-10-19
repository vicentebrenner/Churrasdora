using System;
using System.Security.Cryptography;

namespace Churrasdora.Business.Services
{
    // Código de uso único do app autenticador (RFC 6238: HMAC-SHA1, 30 s, 6 dígitos), usado no 2FA do Super Admin.
    public static class Totp
    {
        private const int PassoSegundos = 30;
        private const int Digitos = 6;
        private const string AlfabetoBase32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

        public static byte[]? DecodificarBase32(string? texto)
        {
            if (string.IsNullOrWhiteSpace(texto)) return null;

            var saida = new byte[texto.Length * 5 / 8];
            int buffer = 0, bits = 0, indice = 0;
            foreach (var c in texto.ToUpperInvariant())
            {
                if (c == '=' || c == ' ' || c == '-') continue;
                var valor = AlfabetoBase32.IndexOf(c);
                if (valor < 0) return null;

                buffer = (buffer << 5) | valor;
                bits += 5;
                if (bits >= 8)
                {
                    bits -= 8;
                    if (indice >= saida.Length) return null;
                    saida[indice++] = (byte)((buffer >> bits) & 0xFF);
                }
            }

            return indice == 0 ? null : saida[..indice];
        }

        public static string Gerar(byte[] chave, long passo)
        {
            var contador = BitConverter.GetBytes(passo);
            if (BitConverter.IsLittleEndian) Array.Reverse(contador);

            var hash = HMACSHA1.HashData(chave, contador);
            var deslocamento = hash[^1] & 0x0F;
            var numero = ((hash[deslocamento] & 0x7F) << 24)
                | (hash[deslocamento + 1] << 16)
                | (hash[deslocamento + 2] << 8)
                | hash[deslocamento + 3];

            return (numero % (int)Math.Pow(10, Digitos)).ToString().PadLeft(Digitos, '0');
        }

        // Aceita o passo atual e um para cada lado (relógio do celular um pouco fora). passoUsado serve para barrar reuso do mesmo código.
        public static bool Validar(string? segredoBase32, string? codigo, DateTime agoraUtc, out long passoUsado)
        {
            passoUsado = 0;
            var chave = DecodificarBase32(segredoBase32);
            var limpo = codigo?.Replace(" ", "");
            if (chave == null || limpo == null || limpo.Length != Digitos) return false;

            var passoAtual = new DateTimeOffset(agoraUtc, TimeSpan.Zero).ToUnixTimeSeconds() / PassoSegundos;
            for (var deslocamento = -1; deslocamento <= 1; deslocamento++)
            {
                var esperado = Gerar(chave, passoAtual + deslocamento);
                if (CryptographicOperations.FixedTimeEquals(System.Text.Encoding.ASCII.GetBytes(esperado), System.Text.Encoding.ASCII.GetBytes(limpo)))
                {
                    passoUsado = passoAtual + deslocamento;
                    return true;
                }
            }

            return false;
        }
    }
}
