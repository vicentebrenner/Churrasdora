using System;
using System.Collections.Generic;
using System.Linq;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;

namespace Churrasdora.Business.Services
{
    public class CalculadoraService : ICalculadoraService
    {
        public Resultado Calcular(Configuracao config, Convidados convidados, string nomeEvento)
        {
            var resultado = new Resultado
            {
                NomeEvento = nomeEvento
            };

            double redutorPetisco = config.Petiscos.Count > 3 ? 0.9 : 1.0;

            double pesoTotalCarne = CalcularPesoTotal(convidados) * redutorPetisco;
            resultado.TotalCarneKg = pesoTotalCarne;

            ProcessarCategoria(config.CortesBovinos, CategoriaItem.CarneBovina, pesoTotalCarne, config.CortesBovinos.Count, resultado);

            ProcessarCategoria(config.CortesFrango, CategoriaItem.CarneFrango, pesoTotalCarne * 0.2, config.CortesFrango.Count, resultado);

            ProcessarCategoria(config.CortesSuinos, CategoriaItem.CarneSuina, pesoTotalCarne * 0.2, config.CortesSuinos.Count, resultado);

            foreach (var petisco in config.Petiscos)
            {
                string nome = petisco.ToString();
                double qtdPetisco = convidados.CalcularTotalPessoas() * 0.15;

                resultado.ListaDeCompras.Add(new ItemCompra
                {
                    NomeEvento = nomeEvento,
                    Nome = nome,
                    Categoria = CategoriaItem.Petisco,
                    Quantidade = qtdPetisco,
                    UnidadeMedida = "kg",
                    ValorAproximado = qtdPetisco * ObterPrecoMedio(nome),
                    Comprado = false
                });
            }

            if (config.CalcularCarvao)
            {
                double fatorCarvao = pesoTotalCarne >= 10.0 ? 1.2 : 1.0;
                double totalCarvaoKg = pesoTotalCarne * fatorCarvao;

                resultado.SacosCarvao = (int)Math.Ceiling(totalCarvaoKg / 5.0);

                resultado.ListaDeCompras.Add(new ItemCompra
                {
                    NomeEvento = nomeEvento,
                    Nome = "Carvão",
                    Categoria = CategoriaItem.Outros,
                    Quantidade = resultado.SacosCarvao,
                    UnidadeMedida = "Saco 5kg",
                    ValorAproximado = resultado.SacosCarvao * 25.0,
                    Comprado = false
                });
            }

            resultado.CalcularDivisaoPorPagante(convidados);
            return resultado;
        }

        private double CalcularPesoTotal(Convidados c)
        {
            return ((c.Homens * 0.5) + (c.Idosos * 0.4) + (c.Mulheres * 0.3) + (c.Criancas * 0.2));
        }

        private void ProcessarCategoria<T>(List<T> cortes, CategoriaItem categoria, double pesoTotal, int totalCortes, Resultado res)
        {
            if (totalCortes == 0) return;

            double pesoPorItem = pesoTotal / totalCortes;

            foreach (var corte in cortes)
            {
                string nome = corte?.ToString() ?? "Item";
                res.ListaDeCompras.Add(new ItemCompra
                {
                    NomeEvento = res.NomeEvento,
                    Nome = nome,
                    Categoria = categoria,
                    Quantidade = pesoPorItem,
                    UnidadeMedida = "kg",
                    ValorAproximado = pesoPorItem * ObterPrecoMedio(nome),
                    Comprado = false
                });
            }
        }

        private double ObterPrecoMedio(string nomeItem)
        {
            return nomeItem switch
            {
                // === CORTES BOVINOS ===
                "Picanha" => 85.00,
                "Costela" => 45.00,
                "Fraldinha" => 55.00,
                "Alcatra" => 58.00,
                "ContraFile" => 52.00,
                "Maminha" => 48.00,
                "Vazio" => 62.00,
                "Entrecot" => 65.00,
                "Chuleta" => 42.00,
                "Cupim" => 40.00,
                "FileMignon" => 95.00,
                "Matambre" => 38.00,

                // === CORTES SUÍNOS ===
                "Costelinha" => 32.00,
                "Lombo" => 28.00,
                "Pernil" => 22.00,
                "Barriga" => 35.00,
                "PicanhaSuina" => 38.00,
                "CopaLombo" => 26.00,
                "FileMignonSuino" => 34.00,

                // === CORTES DE FRANGO ===
                "Coxa" => 14.00,
                "Sobrecoxa" => 16.00,
                "Asa" => 18.00,
                "Peito" => 22.00,
                "Tulipa" => 24.00,
                "CoxinhaDaAsa" => 19.00,
                "FileDePeito" => 23.00,

                // === PETISCOS E OUTROS ===
                "PaoDeAlho" => 15.00,
                "Coracaozinho" => 42.00,
                "Salsichao" => 22.00,
                "Linguica" => 25.00,
                "Farofa" => 10.00,
                "Pao" => 8.00,
                "QueijoCoalho" => 35.00,
                "Maionese" => 15.00,
                "Vinagrete" => 12.00,
                "BatataAssada" => 10.00,
                "AbacaxiAssado" => 10.00,

                _ => 30.00
            };
        }
    }
}