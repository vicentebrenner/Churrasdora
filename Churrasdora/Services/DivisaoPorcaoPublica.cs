using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Services;

public record AcertoPorcao(double? Valor, double Credito, double Devido, double AReceber, double AjudaDoCredito);

public static class DivisaoPorcaoPublica
{
    private static readonly HashSet<string> Alcoolicas = ["Cerveja", "Vinho", "Ice", "Chopp", "Beats"];

    public static AcertoPorcao Calcular(ContaPublica conta, ConvidadoNomeado eu)
    {
        var convidados = conta.Nomeados.Contains(eu) ? conta.Nomeados : [.. conta.Nomeados, eu];
        // Número de pagantes escolhido pelo dono: partes iguais, e só paga quem ele marcou.
        var manual = conta.PagantesManual > 0;
        bool CriancaFora(ConvidadoNomeado c) => c.Tipo == TipoConvidado.Crianca && !conta.CobrarCriancas;
        bool Paga(ConvidadoNomeado c) => !c.NaoPaga && (manual ? c.PagaManual : !CriancaFora(c));
        bool Bebe(ConvidadoNomeado c) => c.Tipo != TipoConvidado.Crianca && !c.NaoBebeAlcool;
        bool Come(ConvidadoNomeado c) => !c.NaoComeCarne;
        int Pagantes(TipoConvidado tipo, int quantidade) =>
            Math.Max(0, quantidade - convidados.Count(c => c.Tipo == tipo && c.NaoPaga));

        int adultos = Pagantes(TipoConvidado.Homem, conta.Homens) + Pagantes(TipoConvidado.Mulher, conta.Mulheres);
        int pagantes = adultos + (conta.CobrarCriancas ? Pagantes(TipoConvidado.Crianca, conta.Criancas) : 0);
        int bebedores = adultos - Math.Clamp(conta.NaoBebemAlcool - convidados.Count(c =>
            !Paga(c) && c.Tipo != TipoConvidado.Crianca && c.NaoBebeAlcool), 0, adultos);
        int vegetarianos = Math.Clamp(conta.NaoComemCarne - convidados.Count(c => !Paga(c) && c.NaoComeCarne), 0, pagantes);
        if (manual)
        {
            pagantes = Math.Max(conta.PagantesManual!.Value, convidados.Count(Paga));
            bebedores = pagantes;
            vegetarianos = 0;
        }
        double FatorPorcao(ConvidadoNomeado c) => manual ? 1 : PorcaoRegras.Fator(c.Porcao);
        int comemCarne = pagantes - vegetarianos;
        double Peso(int quantidade, Func<ConvidadoNomeado, bool> aceita) =>
            quantidade + convidados.Where(c => Paga(c) && aceita(c)).Sum(c => FatorPorcao(c) - 1);
        var pesoGeral = Peso(pagantes, _ => true);
        var pesoCarne = Peso(comemCarne, Come);
        var pesoAlcool = Peso(bebedores, Bebe);

        string Chave(ItemConta item) => $"{item.Categoria}|{item.Nome}";
        var chaves = conta.Itens.Select(Chave).ToHashSet();
        var excluidos = new HashSet<string>();
        var creditos = convidados.ToDictionary(c => c, c =>
        {
            double rachar = 0, semTroco = 0;
            foreach (var bruto in c.LevaDetalhes)
            {
                if (LevaDetalhes.Ler(bruto) is not { } detalhe || !chaves.Contains(detalhe.Chave)) continue;
                if (detalhe.Modo == LevaDetalhes.ModoPorContaDele) excluidos.Add(detalhe.Chave);
                else if (detalhe.Centavos > 0)
                {
                    if (detalhe.Modo == LevaDetalhes.ModoSemTroco) semTroco += detalhe.Centavos / 100.0;
                    else rachar += detalhe.Centavos / 100.0;
                }
            }
            return (rachar, semTroco);
        });
        var itens = conta.Itens.Where(i => !excluidos.Contains(Chave(i))).ToList();
        bool Alcool(ItemConta i) => i.BebidaAlcoolica || Alcoolicas.Contains(i.Nome);
        bool Carne(ItemConta i) => (CategoriaItem)i.Categoria is CategoriaItem.CarneBovina or CategoriaItem.CarneSuina
            or CategoriaItem.CarneFrango or CategoriaItem.CarneCordeiro;
        var total = itens.Sum(i => i.ValorAproximado);
        var carne = itens.Where(Carne).Sum(i => i.ValorAproximado);
        var alcool = itens.Where(Alcool).Sum(i => i.ValorAproximado);
        var consumo = itens.Where(i => ((CategoriaItem)i.Categoria is CategoriaItem.Petisco or CategoriaItem.Bebida) && !Alcool(i)).Sum(i => i.ValorAproximado);

        double? Parte(ConvidadoNomeado c, double fator)
        {
            if (!Paga(c)) return null;
            var valorCarne = carne * fator;
            var valorAlcool = alcool * fator;
            var valorConsumo = consumo * fator;
            var carneSeparada = valorCarne > 0 && comemCarne > 0 && vegetarianos > 0;
            var alcoolSeparado = valorAlcool > 0 && bebedores > 0 && bebedores < pagantes;
            double Dividir(double valor, double peso) => valor / (peso == 0 ? 1 : peso);
            var baseIgual = pagantes > 0 ? (total * fator - valorCarne - valorAlcool - valorConsumo) / pagantes : 0;
            var parteCarne = Come(c) || !carneSeparada ? Dividir(valorCarne, carneSeparada ? pesoCarne : pesoGeral) : 0;
            var parteAlcool = Bebe(c) || !alcoolSeparado ? Dividir(valorAlcool, alcoolSeparado ? pesoAlcool : pesoGeral) : 0;
            return baseIgual + FatorPorcao(c) * (parteCarne + parteAlcool + Dividir(valorConsumo, pesoGeral));
        }

        var ajuda = convidados.Sum(c => c.Ajuda);
        double Fator(double absorvida) => total > 0 ? Math.Max(0, total - ajuda - absorvida) / total : 1;
        var fator = Fator(0);
        var semTroco = creditos.Where(c => c.Value.semTroco > 0).ToList();
        for (var i = 0; i < 200 && semTroco.Count > 0; i++)
        {
            var proximo = Fator(semTroco.Sum(c => Math.Max(0, c.Value.semTroco - ((Parte(c.Key, fator) ?? 0) + c.Key.Ajuda))));
            var convergiu = Math.Abs(proximo - fator) < 1e-12;
            fator = proximo;
            if (convergiu) break;
        }

        var valor = Parte(eu, fator);
        var credito = creditos[eu].rachar + creditos[eu].semTroco;
        var excesso = credito - ((valor ?? 0) + eu.Ajuda);
        var aReceber = Math.Min(creditos[eu].rachar, Math.Max(0, excesso));
        return new(valor, credito, Math.Max(0, -excesso), aReceber, Math.Max(0, excesso - aReceber));
    }
}
