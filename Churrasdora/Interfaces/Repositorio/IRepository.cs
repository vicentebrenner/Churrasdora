using System;
using System.Collections.Generic;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IRepository<T>
    {
        void Add(T item);
        T Get(Guid id);
        IEnumerable<T> GetAll();
        void Update(T item);
        void Delete(Guid id);
    }
}