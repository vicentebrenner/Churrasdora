using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Services
{
    public class CalculadoraService : ICalculadoraService
    {
        // Constantes para fatores de consumo por pessoa (em kg)
        private const double ConsumoHomem = 0.5;
        private const double ConsumoIdoso = 0.4;
        private const double ConsumoMulher = 0.3;
        private const double ConsumoCrianca = 0.2;
        private const double ConsumoPetiscoPorPessoa = 0.15;
        private const double ProporcaoFrangoSuino = 0.2;
        // Pesos relativos usados SÓ quando não há carne bovina selecionada: nesse caso,
        // frango/suíno deixam de ser um "extra" de 20% e passam a ser a carne principal,
        // então dividem pesoTotalCarne proporcionalmente entre si (ver Calcular()).
        private const double PesoRelativoFrango = 0.7;
        private const double PesoRelativoSuino = 0.85;
        private const double RedutorPetisco = 0.9;
        private const double FatorCarvaoGrande = 1.2;
        private const double PesoSacoCarvao = 5.0;

        // Pães por convidado (unidades), proporcional ao mesmo perfil de consumo das carnes acima
        private const double PaoPorHomem = 3;
        private const double PaoPorIdoso = 2;
        private const double PaoPorMulher = 2;
        private const double PaoPorCrianca = 1;
        private const double PrecoPadrao = 30.00;

        private readonly IPrecoProdutoRepository _precoProdutoRepository;

        /// <summary>
        /// Dicionário de fallback com preços médios por kg, derivado de PrecosFallback
        /// (fonte única também usada para popular o banco no primeiro start — ver Program.cs).
        /// Usado apenas quando a tabela PrecoProdutos estiver vazia
        /// (ex: primeira execução antes do scraper rodar).
        /// </summary>
        private static readonly Dictionary<string, double> PrecosMediosFallback =
            PrecosFallback.Itens.ToDictionary(item => item.Nome, item => (double)item.Valor);

        // Cache em memória dos preços do banco para a requisição atual.
        // Carregado uma vez por instância (Scoped), evitando múltiplas queries ao banco.
        private Dictionary<string, double>? _precosCache;

        public CalculadoraService(IPrecoProdutoRepository precoProdutoRepository)
        {
            _precoProdutoRepository = precoProdutoRepository;
        }

        // Método principal do algoritmo: É aqui que todas as informações (Configurações e Convidados)
        // se juntam para calcular a quantidade e os itens necessários para o churrasco.
        public async Task<Resultado> Calcular(Configuracao config, Convidados convidados, string nomeEvento)
        {
            // Carrega os preços do banco de dados (ou fallback) uma única vez antes dos cálculos
            await CarregarPrecosAsync();

            // Cria um novo objeto que vai armazenar todo o resultado da conta (listas e valores).
            var resultado = new Resultado
            {
                NomeEvento = nomeEvento
            };

            // Regra de negócio (redutor de carne): 
            // Se houverem muitos tipos diferentes de petiscos selecionados (mais de 3), as pessoas tendem a comer menos carne.
            // Por isso, aplica-se um redutor de 10% (multiplica por 0.9) na quantidade total de carne calculada.
            double redutorPetisco = config.Petiscos.Count > 3 ? RedutorPetisco : 1.0;

            // Margem extra escolhida pelo usuário ("quero comprar X% a mais"), aplicada como
            // multiplicador sobre toda quantidade calculada (carnes, petiscos e carvão).
            // Clamp defensivo: o formulário já limita 0-100, mas não confiamos só no client.
            double fatorMargem = 1.0 + (Math.Clamp(config.MargemExtra, 0, 100) / 100.0);

            // 1. Calcula o peso base de carne necessário, considerando o perfil de cada convidado
            // 2. Multiplica pelo redutor (caso tenham muitos petiscos listados acima)
            // 3. Aplica a margem extra (o carvão herda esse aumento automaticamente, pois seu
            //    cálculo abaixo é proporcional a pesoTotalCarne)
            double pesoTotalCarne = CalcularPesoTotal(convidados) * redutorPetisco * fatorMargem;
            resultado.TotalCarneKg = pesoTotalCarne;

            // Decide como pesoTotalCarne se divide entre bovina/frango/suína.
            //
            // Caso comum (tem bovina selecionada): bovina é a base e recebe o total calculado;
            // frango/suíno (se também selecionados) entram como uma variação extra de 20% cada,
            // por cima do total — comportamento original, mantido sem mudanças.
            //
            // Caso sem carne bovina: frango e/ou suíno PASSAM A SER a carne principal do
            // churrasco, então dividem pesoTotalCarne proporcionalmente entre si (por peso
            // relativo), em vez de cada um ficar preso ao mesmo 20% fixo de antes — que dava uma
            // quantidade final ridiculamente baixa quando, por exemplo, só havia frango escolhido
            // (ex.: 3 homens = 1,5kg de orçamento total, mas frango sozinho só ganhava 0,2 = 0,3kg
            // no total, divididos ainda entre os cortes escolhidos).
            bool temBovino = config.CortesBovinos.Count > 0;
            bool temFrango = config.CortesFrango.Count > 0;
            bool temSuino = config.CortesSuinos.Count > 0;

            double pesoBovino = temBovino ? pesoTotalCarne : 0;
            double pesoFrango;
            double pesoSuino;

            if (temBovino)
            {
                pesoFrango = temFrango ? pesoTotalCarne * ProporcaoFrangoSuino : 0;
                pesoSuino = temSuino ? pesoTotalCarne * ProporcaoFrangoSuino : 0;
            }
            else
            {
                double somaPesos = (temFrango ? PesoRelativoFrango : 0) + (temSuino ? PesoRelativoSuino : 0);
                pesoFrango = (temFrango && somaPesos > 0) ? pesoTotalCarne * (PesoRelativoFrango / somaPesos) : 0;
                pesoSuino = (temSuino && somaPesos > 0) ? pesoTotalCarne * (PesoRelativoSuino / somaPesos) : 0;
            }

            ProcessarCategoria(config.CortesBovinos, CategoriaItem.CarneBovina, pesoBovino, config.CortesBovinos.Count, resultado);
            ProcessarCategoria(config.CortesFrango, CategoriaItem.CarneFrango, pesoFrango, config.CortesFrango.Count, resultado);
            ProcessarCategoria(config.CortesSuinos, CategoriaItem.CarneSuina, pesoSuino, config.CortesSuinos.Count, resultado);

            // Adiciona os petiscos (pão de alho, queijo coalho, coraçãozinho, etc.)
            int totalPessoas = convidados.CalcularTotalPessoas();
            foreach (var petisco in config.Petiscos)
            {
                string nome = petisco.ToString();
                double precoMedio = ObterPrecoMedio(nome);

                if (nome == "Pao")
                {
                    // Pão: quantidade varia por tipo de convidado (homem come mais, criança come menos),
                    // sempre R$ 1,00 por unidade (pão francês de padaria, preço não vem do scraper).
                    double qtd = ((convidados.Homens * PaoPorHomem) +
                                  (convidados.Idosos * PaoPorIdoso) +
                                  (convidados.Mulheres * PaoPorMulher) +
                                  (convidados.Criancas * PaoPorCrianca)) * fatorMargem;
                    double valor = qtd * 1.00; // Cada pão custa R$ 1,00
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "unidades", valor);
                }
                else if (nome == "AbacaxiAssado")
                {
                    // Abacaxi: 1 unidade serve 10 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 10.0) * fatorMargem;
                    double valor = qtd * precoMedio; // R$ 10.00 por unidade
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "unidades", valor);
                }
                else if (nome == "PaoDeAlho")
                {
                    // Pão de alho: 1 pacote serve 4 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 4.0) * fatorMargem;
                    double valor = qtd * precoMedio; // R$ 15.00 por pacote
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacotes", valor);
                }
                else if (nome == "QueijoCoalho")
                {
                    // Queijo Coalho: 1 pacote serve 4 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 4.0) * fatorMargem;
                    double valor = qtd * precoMedio; // R$ 35.00 por pacote
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacotes", valor);
                }
                else if (nome == "Maionese")
                {
                    // Maionese: 1 pote (500g) serve 10 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 10.0) * fatorMargem;
                    double valor = qtd * precoMedio; // R$ 15.00 por pote
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "potes", valor);
                }
                else if (nome == "Farofa")
                {
                    // Farofa: 1 pacote (500g) serve 15 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 15.0) * fatorMargem;
                    double valor = qtd * precoMedio; // R$ 10.00 por pacote
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacotes", valor);
                }
                else if (nome == "SalGrosso")
                {
                    // Sal Grosso: 1kg serve 10 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 10.0) * fatorMargem;
                    double valor = qtd * precoMedio; // R$ 5.00 por kg
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "kg", valor);
                }
                else
                {
                    // Outros petiscos por peso (Coraçãozinho, Salsichão, Linguiça, Vinagrete, Batata)
                    double qtd = totalPessoas * ConsumoPetiscoPorPessoa * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "kg", valor);
                }
            }

            // Se o usuário marcou na tela que quer calcular o Carvão...
            if (config.CalcularCarvao)
            {
                // Regra para o Carvão: 
                // Se vai ter mais de 10Kg de carne, é um churrasco possivelmente longo, vai queimar mais carvão. Fator ganha 20%.
                double fatorCarvao = pesoTotalCarne >= 10.0 ? FatorCarvaoGrande : 1.0;
                double totalCarvaoKg = pesoTotalCarne * fatorCarvao;

                // Cada saco de carvão tem em média 5kg. Então divide-se o peso total do carvão necessário por 5.
                // Math.Ceiling arredonda para cima, pois não se vende saco fragmentado no mercado (ex: precisa de 6kg = leva 2 sacos de 5kg).
                resultado.SacosCarvao = (int)Math.Ceiling(totalCarvaoKg / PesoSacoCarvao);

                // Adiciona o carvão na lista de itens que devem ser comprados.
                // Preço por saco vem do mesmo sistema editável dos outros itens (banco/fallback).
                AdicionarItemCompra(resultado, "Carvão", CategoriaItem.Outros, resultado.SacosCarvao, "Saco 5kg", resultado.SacosCarvao * ObterPrecoMedio("Carvão"));
            }

            // Depois de calcular todos os valores em R$ da lista de compras, 
            // chama um método do próprio 'Resultado' que pega o Custo Total aproximado e divide APENAS pelas pessoas que bebem/pagam.
            resultado.CalcularDivisaoPorPagante(convidados);

            // Retorna o resultado completo de volta pra quem chamou o Algoritmo (como um Controller).
            return resultado;
        }

        /// <summary>
        /// Carrega os preços do banco de dados para o cache em memória desta instância.
        /// Se o banco estiver vazio, usa o dicionário de fallback com preços hardcoded.
        /// </summary>
        private async Task CarregarPrecosAsync()
        {
            if (_precosCache != null) return; // Já carregado para esta requisição

            try
            {
                var precosNoBanco = (await _precoProdutoRepository.ObterTodos()).ToList();

                if (precosNoBanco.Count > 0)
                {
                    // Banco tem dados: usa preços reais do scraping
                    _precosCache = precosNoBanco.ToDictionary(
                        p => p.NomeProduto,
                        p => (double)p.ValorPorKg);
                }
                else
                {
                    // Banco vazio (primeira execução ou scraper ainda não rodou): usa fallback
                    _precosCache = new Dictionary<string, double>(PrecosMediosFallback);
                }
            }
            catch
            {
                // Em caso de falha na consulta ao banco, usa fallback para não quebrar a calculadora
                _precosCache = new Dictionary<string, double>(PrecosMediosFallback);
            }
        }

        // Método auxiliar para calcular quantos Quilos de carne a festa inteira irá consumir.
        // Ele multiplica a quantidade de cada tipo de pessoa por um fator de consumo diferente.
        private double CalcularPesoTotal(Convidados c)
        {
            return ((c.Homens * ConsumoHomem) +    // Homem come em média 500g (0.5kg)
                    (c.Idosos * ConsumoIdoso) +    // Idoso come em média 400g (0.4kg)
                    (c.Mulheres * ConsumoMulher) + // Mulher come em média 300g (0.3kg)
                    (c.Criancas * ConsumoCrianca)); // Criança come em média 200g (0.2kg)
        }

        // Método auxiliar para adicionar itens à lista de compras
        private void AdicionarItemCompra(Resultado resultado, string nome, CategoriaItem categoria, double quantidade, string unidade, double valorAproximado)
        {
            resultado.ListaDeCompras.Add(new ItemCompra
            {
                NomeEvento = resultado.NomeEvento,
                Nome = ObterNomeExibicao(nome),
                Categoria = categoria,
                Quantidade = quantidade,
                UnidadeMedida = unidade,
                ValorAproximado = valorAproximado,
                Comprado = false
            });
        }

        // Traduz o nome do Enum para uma exibição amigável com espaços e acentuação
        private string ObterNomeExibicao(string nomeEnum)
        {
            return nomeEnum switch
            {
                "ContraFile"    => "Contra Filé",
                "FileMignon"    => "Filé Mignon",
                "PicanhaSuina"  => "Picanha Suína",
                "CopaLombo"     => "Copa Lombo",
                "FileMignonSuino" => "Filé Mignon Suíno",
                "Sobrecoxa"     => "Sobre Coxa",
                "CoxinhaDaAsa"  => "Coxinha da Asa",
                "FileDePeito"   => "Filé de Peito",
                "PaoDeAlho"     => "Pão de Alho",
                "Coracaozinho"  => "Coraçãozinho",
                "Salsichao"     => "Salsichão",
                "Linguica"      => "Linguiça",
                "Pao"           => "Pão",
                "QueijoCoalho"  => "Queijo Coalho",
                "BatataAssada"  => "Batata Assada",
                "AbacaxiAssado" => "Abacaxi Assado",
                "SalGrosso"     => "Sal Grosso",
                _               => nomeEnum
            };
        }

        // Método genérico que processa qualquer tipo de item (Bovino, Suíno, Frango) e joga na lista de compras.
        // Parâmetros:
        // - cortes: A lista do que foi escolhido na interface (Ex: Só picanha, ou picanha e maminha)
        // - categoria: Categoria do item (Enum) para organizar tudo corretamente
        // - pesoTotal: Quantidade total (em Kg) reservada para TODA essa categoria de carnes
        // - totalCortes: Quantos cortes diferentes o usuário escolheu (para dividir o peso)
        // - res: A classe Resultado que está sendo montada
        private void ProcessarCategoria<T>(List<T> cortes, CategoriaItem categoria, double pesoTotal, int totalCortes, Resultado res)
        {
            // Se o usuário não escolheu nenhuma carne para essa categoria específica, não faz nada (encerra).
            if (totalCortes == 0) return;

            // Divide a quantidade de carne equitativamente pela quantidade de cortes diferentes escolhidos.
            // Exemplo: 10Kg de carne entre Picanha e Maminha = 5Kg para cada tipo.
            double pesoPorItem = pesoTotal / totalCortes;

            // Loop para cadastrar cada corte de carne no "carrinho" (na lista)
            foreach (var corte in cortes)
            {
                // Pega o nome descritivo (ex: 'Picanha') do Enumerador
                string nome = corte?.ToString() ?? "Item";

                // Insere no carrinho de compras
                AdicionarItemCompra(res, nome, categoria, pesoPorItem, "kg", pesoPorItem * ObterPrecoMedio(nome));
            }
        }

        /// <summary>
        /// Retorna o preço por kg de um item.
        /// Prioridade: (1) Cache carregado do banco (preços do scraper) → (2) Fallback hardcoded.
        /// </summary>
        private double ObterPrecoMedio(string nomeItem)
        {
            // Tenta o cache (já carregado do banco ou fallback)
            if (_precosCache != null && _precosCache.TryGetValue(nomeItem, out double precoCache))
                return precoCache;

            // Última linha de defesa: fallback direto
            return PrecosMediosFallback.TryGetValue(nomeItem, out double precoFallback)
                ? precoFallback
                : PrecoPadrao;
        }
    }
}